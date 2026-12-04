const { Prisma } = require('@prisma/client');

const readPassScore = (quiz) => {
  if (!quiz.QuizConfig) return 70;
  try {
    const config = JSON.parse(quiz.QuizConfig);
    const value = Number(config && config.passScore);
    return Number.isFinite(value) ? value : 70;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return 70;
  }
};

const evaluateCourseCompletion = async (prismaClient, userId, courseId) => {
  const [lessons, allExercises, enrollmentRows] = await Promise.all([
    prismaClient.lessons.findMany({
      where: { Chapters: { CourseID: courseId }, Status: 'Published' },
      select: { LessonID: true }
    }),
    prismaClient.exercises.findMany({
      where: {
        Status: 'Published',
        OR: [
          { Lessons: { Status: 'Published', Chapters: { CourseID: courseId } } },
          { KnowledgeTopics: { CourseID: courseId } }
        ]
      },
      select: { ExerciseID: true, Type: true, MaxScore: true, QuizConfig: true }
    }),
    prismaClient.$queryRaw(Prisma.sql`
      SELECT [CompletedAt], [CompletionSnapshot]
      FROM [dbo].[Enrollments]
      WHERE [UserID] = ${userId} AND [CourseID] = ${courseId}
    `)
  ]);

  const quizzes = allExercises.filter((exercise) => exercise.Type === 'Quiz');
  const practiceExercises = allExercises.filter((exercise) => exercise.Type !== 'Quiz');
  const lessonIds = lessons.map((lesson) => lesson.LessonID);
  const quizIds = quizzes.map((quiz) => quiz.ExerciseID);
  const exerciseIds = practiceExercises.map((exercise) => exercise.ExerciseID);

  const [completedLessonRows, quizAttemptRows] = await Promise.all([
    lessonIds.length
      ? prismaClient.learningActivities.findMany({
          where: {
            UserID: userId,
            CourseID: courseId,
            LessonID: { in: lessonIds },
            ActionType: 'LessonCompleted',
            IsCompleted: true
          },
          select: { LessonID: true }
        })
      : Promise.resolve([]),
    quizIds.length
      ? prismaClient.testAttempts.findMany({
          where: {
            UserID: userId,
            ExerciseID: { in: quizIds },
            GradingStatus: { notIn: ['Pending', 'Draft'] }
          },
          select: { ExerciseID: true, TotalScore: true }
        })
      : Promise.resolve([])
  ]);

  const quizById = new Map(quizzes.map((quiz) => [quiz.ExerciseID, quiz]));
  const passedQuizIds = new Set();
  for (const attempt of quizAttemptRows) {
    const quiz = quizById.get(attempt.ExerciseID);
    if (!quiz) continue;
    const rawScore = Number(attempt.TotalScore) || 0;
    const maximum = Number(quiz.MaxScore) || 10;
    const percentage = rawScore > 10
      ? Math.min(rawScore, 100)
      : Math.min((rawScore / maximum) * 100, 100);
    if (percentage >= readPassScore(quiz)) passedQuizIds.add(quiz.ExerciseID);
  }

  const [exerciseActivityRows, exerciseAttemptRows] = await Promise.all([
    exerciseIds.length
      ? prismaClient.learningActivities.findMany({
          where: {
            UserID: userId,
            CourseID: courseId,
            ExerciseID: { in: exerciseIds },
            ActionType: 'Submit Code',
            IsCompleted: true
          },
          select: { ExerciseID: true }
        })
      : Promise.resolve([]),
    exerciseIds.length
      ? prismaClient.testAttempts.findMany({
          where: { UserID: userId, ExerciseID: { in: exerciseIds } },
          select: { ExerciseID: true, Submissions: { select: { IsCorrect: true } } }
        })
      : Promise.resolve([])
  ]);

  const passedExerciseIds = new Set(
    exerciseActivityRows
      .map((activity) => activity.ExerciseID)
      .filter((exerciseId) => exerciseId !== null)
  );
  for (const attempt of exerciseAttemptRows) {
    if (attempt.Submissions.some((submission) => submission.IsCorrect)) {
      passedExerciseIds.add(attempt.ExerciseID);
    }
  }

  const requirements = {
    lessons: { completed: completedLessonRows.length, total: lessons.length },
    quizzes: { passed: passedQuizIds.size, total: quizzes.length },
    exercises: { passed: passedExerciseIds.size, total: practiceExercises.length }
  };
  const completed = requirements.lessons.total > 0 &&
    requirements.lessons.completed === requirements.lessons.total &&
    requirements.quizzes.passed === requirements.quizzes.total &&
    requirements.exercises.passed === requirements.exercises.total;

  return {
    completed,
    progressPercent: requirements.lessons.total
      ? Number(((requirements.lessons.completed / requirements.lessons.total) * 100).toFixed(2))
      : 0,
    completedAt: enrollmentRows[0]?.CompletedAt || null,
    requirements
  };
};

const getCompletedCourseIds = async (prismaClient, userId) => {
  const rows = await prismaClient.$queryRaw(Prisma.sql`
    SELECT [CourseID]
    FROM [dbo].[Enrollments]
    WHERE [UserID] = ${userId} AND [Status] = N'Active' AND [CompletedAt] IS NOT NULL
  `);
  return new Set(rows.map((row) => Number(row.CourseID)));
};

const syncCourseCompletion = async (prismaClient, userId, courseId) => {
  const evaluation = await evaluateCourseCompletion(prismaClient, userId, courseId);
  if (!evaluation.completed) return evaluation;

  const snapshot = JSON.stringify({
    rule: 'lessons+quizzes+exercises',
    evaluatedAt: new Date().toISOString(),
    lessons: evaluation.requirements.lessons,
    quizzes: evaluation.requirements.quizzes,
    exercises: evaluation.requirements.exercises
  });

  await prismaClient.$executeRaw(Prisma.sql`
    UPDATE [dbo].[Enrollments]
    SET [CompletedAt] = CASE WHEN [CompletedAt] IS NULL THEN SYSDATETIME() ELSE [CompletedAt] END,
        [CompletionSnapshot] = ${snapshot}
    WHERE [UserID] = ${userId} AND [CourseID] = ${courseId} AND [Status] = N'Active'
  `);

  return evaluateCourseCompletion(prismaClient, userId, courseId);
};

module.exports = {
  evaluateCourseCompletion,
  getCompletedCourseIds,
  syncCourseCompletion
};
