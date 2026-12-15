const { prisma, Prisma } = require('./teacher.shared');

const calculateScorePercentage = (score, maxScore) => {
  const scoreValue = Number(score);
  const maxScoreValue = Number(maxScore);
  if (!Number.isFinite(scoreValue)) return 0;
  const scoreScale = scoreValue > 10 ? 100 : maxScoreValue || 10;
  return Math.min(100, Math.max(0, scoreValue / scoreScale * 100));
};

const getTeacherDashboard = async (req, res) => {
  try {
    const teacherId = req.user.userId;
    const requestedCourseId = req.query.courseId === undefined ? null : Number(req.query.courseId);
    if (
      req.query.courseId !== undefined &&
      (!Number.isSafeInteger(requestedCourseId) || requestedCourseId <= 0)
    ) {
      return res.status(400).json({ success: false, message: 'ID khóa học không hợp lệ.' });
    }

    const courses = await prisma.courses.findMany({
      where: { InstructorID: teacherId },
      orderBy: { Title: 'asc' },
      select: { CourseID: true, Title: true }
    });
    const course = requestedCourseId
      ? courses.find((item) => item.CourseID === requestedCourseId)
      : courses[0];
    if (requestedCourseId && !course) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy khóa học thuộc quyền quản lý của bạn.' });
    }
    if (!course) return res.status(200).json({ success: true, data: null, courses: [] });

    const [activeEnrollments, pendingApprovals, publishedLessons, topicProgress] = await Promise.all([
      prisma.enrollments.findMany({
        where: { CourseID: course.CourseID, Status: 'Active' },
        include: { Users: { select: { UserID: true, FullName: true, Email: true, StudentID: true } } },
        orderBy: { EnrolledAt: 'asc' }
      }),
      prisma.enrollments.count({ where: { CourseID: course.CourseID, Status: 'Pending' } }),
      prisma.lessons.findMany({
        where: { Chapters: { CourseID: course.CourseID }, Status: 'Published' },
        select: { LessonID: true, Title: true, Chapters: { select: { Title: true } } }
      }),
      prisma.studentTopicProgress.findMany({
        where: { KnowledgeTopics: { CourseID: course.CourseID } },
        select: {
          UserID: true,
          MasteryLevel: true,
          KnowledgeTopics: { select: { TopicName: true } }
        }
      })
    ]);

    const studentIds = activeEnrollments.map((enrollment) => enrollment.UserID);
    const completedEnrollmentRows = await prisma.$queryRaw(Prisma.sql`
      SELECT [UserID]
      FROM [dbo].[Enrollments]
      WHERE [CourseID] = ${course.CourseID} AND [Status] = N'Active' AND [CompletedAt] IS NOT NULL
    `);
    const completedUserIds = new Set(completedEnrollmentRows.map((row) => Number(row.UserID)));
    const [activities, attempts] = studentIds.length
      ? await Promise.all([
          prisma.learningActivities.findMany({
            where: { CourseID: course.CourseID, UserID: { in: studentIds } },
            select: {
              UserID: true,
              LessonID: true,
              ExerciseID: true,
              ActionType: true,
              TimeSpentSeconds: true,
              Score: true,
              IsCompleted: true,
              CreatedAt: true
            },
            orderBy: { CreatedAt: 'desc' }
          }),
          prisma.testAttempts.findMany({
            where: {
              UserID: { in: studentIds },
              Exercises: {
                Type: { in: ['Quiz', 'Practice'] },
                OR: [
                  { Lessons: { Chapters: { CourseID: course.CourseID } } },
                  { KnowledgeTopics: { CourseID: course.CourseID } }
                ]
              }
            },
            include: { Exercises: { select: { MaxScore: true } } }
          })
        ])
      : [[], []];

    const publishedLessonIds = new Set(publishedLessons.map((lesson) => lesson.LessonID));
    const activitiesByStudent = new Map();
    for (const activity of activities) {
      if (!activitiesByStudent.has(activity.UserID)) activitiesByStudent.set(activity.UserID, []);
      activitiesByStudent.get(activity.UserID).push(activity);
    }
    const gradedAttemptsByStudent = new Map();
    for (const attempt of attempts) {
      if (['Pending', 'PendingReview', 'Draft'].includes(attempt.GradingStatus)) continue;
      if (!gradedAttemptsByStudent.has(attempt.UserID)) gradedAttemptsByStudent.set(attempt.UserID, []);
      gradedAttemptsByStudent.get(attempt.UserID).push(attempt);
    }

    const students = activeEnrollments.map((enrollment) => {
      const studentActivities = activitiesByStudent.get(enrollment.UserID) || [];
      const completedLessonIds = new Set(studentActivities
        .filter((activity) =>
          activity.ActionType === 'LessonCompleted' &&
          activity.IsCompleted &&
          publishedLessonIds.has(activity.LessonID)
        )
        .map((activity) => activity.LessonID));
      const studentAttempts = gradedAttemptsByStudent.get(enrollment.UserID) || [];
      const scores = studentAttempts
        .filter((attempt) => Number(attempt.Exercises.MaxScore) > 0)
        .map((attempt) => calculateScorePercentage(attempt.TotalScore, attempt.Exercises.MaxScore));
      const lastActivity = studentActivities[0]?.CreatedAt || null;
      const weakTopics = topicProgress
        .filter((progress) => progress.UserID === enrollment.UserID && Number(progress.MasteryLevel) < 60)
        .map((progress) => progress.KnowledgeTopics.TopicName);
      const completion = publishedLessons.length
        ? Math.round(completedLessonIds.size / publishedLessons.length * 100)
        : 0;
      const isRecentlyActive = lastActivity &&
        Date.now() - new Date(lastActivity).getTime() <= 7 * 24 * 60 * 60 * 1000;

      return {
        id: enrollment.UserID,
        name: enrollment.Users.FullName || enrollment.Users.Email,
        studentId: enrollment.Users.StudentID,
        avatar: (enrollment.Users.FullName || enrollment.Users.Email)
          .split(/\s+/).filter(Boolean).slice(-2).map((part) => part[0]).join('').toUpperCase(),
        progress: completion,
        completed: completedUserIds.has(enrollment.UserID),
        avgScore: scores.length ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length) : null,
        weakTopics,
        lastActive: lastActivity
          ? new Date(lastActivity).toLocaleString('vi-VN')
          : 'Chưa có hoạt động',
        lastActiveAt: lastActivity,
        status: isRecentlyActive ? 'Đang học' : 'Không hoạt động',
        color: 'bg-blue-600'
      };
    });

    const allScores = [...gradedAttemptsByStudent.values()].flat()
      .filter((attempt) => Number(attempt.Exercises.MaxScore) > 0)
      .map((attempt) => calculateScorePercentage(attempt.TotalScore, attempt.Exercises.MaxScore));
    const scoreRanges = [
      { range: '0-40', matches: (score) => score <= 40 },
      { range: '41-60', matches: (score) => score > 40 && score <= 60 },
      { range: '61-75', matches: (score) => score > 60 && score <= 75 },
      { range: '76-90', matches: (score) => score > 75 && score <= 90 },
      { range: '91-100', matches: (score) => score > 90 }
    ];
    const gradeDistribution = scoreRanges.map(({ range, matches }) => {
      const count = allScores.filter(matches).length;
      return { range, count, height: allScores.length ? `${Math.max(4, count / allScores.length * 100)}%` : '0%' };
    });
    const topicTotals = new Map();
    for (const progress of topicProgress) {
      const topicName = progress.KnowledgeTopics.TopicName;
      const current = topicTotals.get(topicName) || { total: 0, count: 0 };
      current.total += Number(progress.MasteryLevel);
      current.count += 1;
      topicTotals.set(topicName, current);
    }
    const hardTopics = [...topicTotals.entries()]
      .map(([name, value]) => ({ name, percent: Math.round(value.total / value.count) }))
      .filter((topic) => topic.percent < 60)
      .sort((left, right) => left.percent - right.percent)
      .slice(0, 5)
      .map((topic) => ({
        ...topic,
        color: 'bg-amber-500',
        text: 'text-amber-600'
      }));
    const completedStudents = students.filter((student) => student.completed).length;
    const inProgressStudents = students.filter((student) => !student.completed && student.progress > 0).length;
    const data = {
      courseId: course.CourseID,
      courseName: course.Title,
      totalStudentsClass: activeEnrollments.length,
      publishedLessonCount: publishedLessons.length,
      stats: {
        totalStudents: activeEnrollments.length,
        activeStudents: students.filter((student) => student.status === 'Đang học').length,
        courseCompletion: students.length ? Math.round(students.reduce((sum, student) => sum + student.progress, 0) / students.length) : 0,
        completedStudents,
        inProgressStudents,
        notStartedStudents: students.filter((student) => !student.completed && student.progress === 0).length,
        avgScore: allScores.length ? Math.round(allScores.reduce((sum, score) => sum + score, 0) / allScores.length) : null
      },
      pendingApprovals,
      gradeDistribution,
      hardTopics,
      students
    };

    return res.status(200).json({
      success: true,
      data,
      courses: courses.map((item) => ({ id: item.CourseID, title: item.Title }))
    });
  } catch (error) {
    console.error('Lỗi lấy dữ liệu Teacher Dashboard:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

const getTeacherStudentProgress = async (req, res) => {
  try {
    const courseId = Number(req.params.courseId);
    const studentId = Number(req.params.studentId);
    if (!Number.isInteger(courseId) || courseId <= 0 || !Number.isInteger(studentId) || studentId <= 0) {
      return res.status(400).json({ success: false, message: 'ID khóa học hoặc học viên không hợp lệ.' });
    }

    const enrollment = await prisma.enrollments.findFirst({
      where: {
        CourseID: courseId,
        UserID: studentId,
        Status: { in: ['Active', 'Removed'] },
        Courses: { InstructorID: req.user.userId }
      },
      include: {
        Courses: { select: { Title: true } },
        Users: { select: { FullName: true, Email: true, StudentID: true } }
      }
    });
    if (!enrollment) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy lịch sử ghi danh của học viên trong khóa học của bạn.' });
    }

    const [publishedLessons, activities, attempts] = await Promise.all([
      prisma.lessons.findMany({
        where: { Chapters: { CourseID: courseId }, Status: 'Published' },
        select: { LessonID: true, Title: true, Chapters: { select: { Title: true } } },
        orderBy: [{ Chapters: { OrderIndex: 'asc' } }, { OrderIndex: 'asc' }]
      }),
      prisma.learningActivities.findMany({
        where: { CourseID: courseId, UserID: studentId },
        include: {
          Lessons: { select: { Title: true } },
          Exercises: { select: { Title: true, Type: true } }
        },
        orderBy: { CreatedAt: 'desc' }
      }),
      prisma.testAttempts.findMany({
        where: {
          UserID: studentId,
          Exercises: {
            Type: { in: ['Quiz', 'Practice'] },
            OR: [
              { Lessons: { Chapters: { CourseID: courseId } } },
              { KnowledgeTopics: { CourseID: courseId } }
            ]
          }
        },
        include: {
          Exercises: { select: { Title: true, MaxScore: true } },
          Submissions: {
            include: {
              Answers: { select: { Content: true } },
              TestQuestions: { select: { Content: true } }
            },
            orderBy: { SubmissionID: 'asc' }
          }
        },
        orderBy: { StartTime: 'desc' }
      })
    ]);

    const publishedLessonIds = new Set(publishedLessons.map((lesson) => lesson.LessonID));
    const completedLessonIds = new Set(activities
      .filter((activity) =>
        activity.ActionType === 'LessonCompleted' &&
        activity.IsCompleted &&
        publishedLessonIds.has(activity.LessonID)
      )
      .map((activity) => activity.LessonID));
    const gradedAttempts = attempts.filter((attempt) => !['Pending', 'PendingReview', 'Draft'].includes(attempt.GradingStatus));
    const scores = gradedAttempts
      .filter((attempt) => Number(attempt.Exercises.MaxScore) > 0)
      .map((attempt) => calculateScorePercentage(attempt.TotalScore, attempt.Exercises.MaxScore));
    const timeSpentSeconds = activities.reduce((total, activity) => total + activity.TimeSpentSeconds, 0);

    return res.status(200).json({
      success: true,
      data: {
        student: {
          id: studentId,
          name: enrollment.Users.FullName || enrollment.Users.Email,
          email: enrollment.Users.Email,
          studentId: enrollment.Users.StudentID
        },
        course: { id: courseId, title: enrollment.Courses.Title },
        summary: {
          lessonCount: publishedLessons.length,
          completedLessonCount: completedLessonIds.size,
          completionPercent: publishedLessons.length
            ? Math.round(completedLessonIds.size / publishedLessons.length * 100)
            : 0,
          timeSpentSeconds,
          averageScore: scores.length
            ? Math.round(scores.reduce((total, score) => total + score, 0) / scores.length)
            : null,
          lastActive: activities[0]?.CreatedAt || null
        },
        lessons: publishedLessons.map((lesson) => ({
          id: lesson.LessonID,
          title: lesson.Title,
          chapter: lesson.Chapters.Title,
          isCompleted: completedLessonIds.has(lesson.LessonID)
        })),
        activities: activities.map((activity) => ({
          id: String(activity.ActivityID),
          actionType: activity.ActionType,
          lessonTitle: activity.Lessons?.Title || null,
          exerciseTitle: activity.Exercises?.Title || null,
          timeSpentSeconds: activity.TimeSpentSeconds,
          score: activity.Score === null ? null : Number(activity.Score),
          isCompleted: activity.IsCompleted,
          createdAt: activity.CreatedAt
        })),
        attempts: attempts.map((attempt) => ({
          id: attempt.AttemptID,
          quizTitle: attempt.Exercises.Title,
          startedAt: attempt.StartTime,
          submittedAt: attempt.EndTime,
          totalScore: Number(attempt.TotalScore),
          maxScore: Number(attempt.Exercises.MaxScore),
          scorePercent: !['Pending', 'PendingReview', 'Draft'].includes(attempt.GradingStatus) && Number(attempt.Exercises.MaxScore) > 0
            ? calculateScorePercentage(attempt.TotalScore, attempt.Exercises.MaxScore)
            : null,
          gradingStatus: attempt.GradingStatus || 'Published',
          answers: attempt.Submissions.map((submission) => {
            let answer = submission.Answers?.Content ?? submission.CodeSubmitted;
            if (typeof submission.CodeSubmitted === 'string') {
              try {
                const parsed = JSON.parse(submission.CodeSubmitted);
                if (parsed && typeof parsed === 'object' && 'answer' in parsed) answer = parsed.answer;
              } catch (error) {
                if (!(error instanceof SyntaxError)) throw error;
              }
            }
            return {
              question: submission.TestQuestions.Content,
              answer: typeof answer === 'string' || typeof answer === 'boolean' ? answer : null,
              score: Number(submission.ScoreEarned),
              isCorrect: submission.IsCorrect
            };
          })
        }))
      }
    });
  } catch (error) {
    console.error('Lỗi lấy tiến độ chi tiết học viên:', error);
    return res.status(500).json({ success: false, message: 'Không thể tải tiến độ học viên.' });
  }
};

// 2. HÀM LẤY DỮ LIỆU LAYOUT (SIDEBAR/TOPBAR)
const getTeacherLayoutData = async (req, res) => {
  try {
    const userId = req.user.userId;

    const user = await prisma.users.findUnique({
      where: { UserID: userId },
      select: { FullName: true }
    });

    if (!user) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy giảng viên' });
    }

    const unreadNotiCount = await prisma.notifications.count({
      where: { UserID: userId, IsRead: false }
    });

    res.status(200).json({
      success: true,
      data: {
        fullName: user.FullName,
        notificationCount: unreadNotiCount
      }
    });
  } catch (error) {
    console.error('Lỗi lấy layout data:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

// Lấy chi tiết quản lý khóa học (Chapters, Lessons...)

module.exports = { getTeacherDashboard, getTeacherStudentProgress, getTeacherLayoutData };
