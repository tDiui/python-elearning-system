const { prisma, Prisma } = require('./student.shared');
const { evaluateCourseCompletion, getCompletedCourseIds } = require('../../utils/courseCompletion');

const buildDashboardInsight = ({
  currentCourse,
  knowledgeMap,
  avgScore,
  hasScoreData,
  totalStudySeconds
}) => {
  const weakestTopic = knowledgeMap
    .filter((topic) => topic.warning)
    .sort((a, b) => a.score - b.score)[0];
  if (weakestTopic) {
    return `Chủ đề "${weakestTopic.name}" đang ở mức ${weakestTopic.score}%. Hãy ôn lại nội dung và làm thêm bài tập thuộc chủ đề này.`;
  }

  if (currentCourse?.totalLessons > 0) {
    if (currentCourse.completedLessons === currentCourse.totalLessons) {
      return `Bạn đã hoàn thành ${currentCourse.completedLessons}/${currentCourse.totalLessons} bài học đã xuất bản trong khóa "${currentCourse.courseName}".`;
    }
    return `Bạn đã hoàn thành ${currentCourse.completedLessons}/${currentCourse.totalLessons} bài học đã xuất bản trong khóa "${currentCourse.courseName}". Tiếp tục với bài học kế tiếp.`;
  }

  if (hasScoreData) {
    return `Điểm trung bình hiện tại là ${avgScore}%. Tiếp tục luyện tập để củng cố kết quả.`;
  }

  if (totalStudySeconds > 0) {
    return `Hệ thống đã ghi nhận ${Math.round(totalStudySeconds / 60)} phút học. Hoàn thành một bài học hoặc làm bài tập để cập nhật tiến độ.`;
  }

  return 'Chưa có đủ dữ liệu học tập để đưa ra nhận định. Hãy bắt đầu học hoặc làm bài tập để Dashboard ghi nhận tiến độ.';
};

const getDashboardData = async (req, res) => {
  try {
    const userId = req.user.userId;
    const requestedCourseId = req.query.courseId === undefined
      ? null
      : typeof req.query.courseId === 'string'
        ? Number(req.query.courseId)
        : Number.NaN;
    if (
      req.query.courseId !== undefined &&
      (!Number.isSafeInteger(requestedCourseId) || requestedCourseId <= 0)
    ) {
      return res.status(400).json({ success: false, message: 'ID khóa học không hợp lệ.' });
    }

    const [user, stats, topicProgress, completedLessonActivities, activityStats, testAttempts, completedExerciseActivities, unreadNotifications, availableEnrollments, activeEnrollment] = await Promise.all([
      prisma.users.findUnique({
        where: { UserID: userId },
        select: { FullName: true }
      }),
      prisma.studentLearningStats.findMany({
        where: { UserID: userId }
      }),
      prisma.studentTopicProgress.findMany({
        where: { UserID: userId },
        include: {
          KnowledgeTopics: {
            select: { TopicName: true }
          }
        },
        orderBy: { LastUpdated: 'desc' }
      }),
      prisma.learningActivities.findMany({
        where: {
          UserID: userId,
          IsCompleted: true,
          ActionType: 'LessonCompleted',
          LessonID: { not: null },
          Lessons: { Status: 'Published' }
        },
        select: { LessonID: true }
      }),
      prisma.learningActivities.aggregate({
        where: { UserID: userId, TimeSpentSeconds: { gt: 0 } },
        _sum: { TimeSpentSeconds: true }
      }),
      prisma.testAttempts.findMany({
        where: { UserID: userId },
        select: {
          TotalScore: true,
          GradingStatus: true,
          Exercises: { select: { Type: true, MaxScore: true } }
        }
      }),
      prisma.learningActivities.findMany({
        where: {
          UserID: userId,
          IsCompleted: true,
          ActionType: 'Submit Code',
          ExerciseID: { not: null }
        },
        select: { ExerciseID: true }
      }),
      prisma.notifications.count({
        where: {
          UserID: userId,
          IsRead: false
        }
      }),
      prisma.enrollments.findMany({
        where: {
          UserID: userId,
          Status: 'Active',
          Courses: { Status: 'Published' }
        },
        orderBy: { EnrolledAt: 'asc' },
        select: {
          CourseID: true,
          Courses: { select: { Title: true } }
        }
      }),
      prisma.enrollments.findFirst({
        where: {
          UserID: userId,
          Status: 'Active',
          ...(requestedCourseId ? { CourseID: requestedCourseId } : {}),
          Courses: { Status: 'Published' }
        },
        orderBy: { EnrolledAt: 'asc' },
        include: {
          Courses: {
            select: {
              CourseID: true,
              Title: true,
              Chapters: {
                orderBy: { ChapterID: 'asc' },
                select: {
                  Title: true,
                  Lessons: {
                    where: { Status: 'Published' },
                    orderBy: { LessonID: 'asc' },
                    select: { LessonID: true, Title: true, DurationMinutes: true, Difficulty: true }
                  }
                }
              }
            }
          }
        }
      })
    ]);

    const completedCourseIds = await getCompletedCourseIds(prisma, userId);

    if (requestedCourseId && !activeEnrollment) {
      return res.status(403).json({
        success: false,
        message: 'Bạn không có ghi danh đang hoạt động trong khóa học này.'
      });
    }

    const statsStudySeconds = stats.reduce((sum, item) => sum + (Number(item.TotalTimeSpentSeconds) || 0), 0);
    const recordedStudySeconds = activityStats._sum?.TimeSpentSeconds;
    const totalStudySeconds = recordedStudySeconds === null || recordedStudySeconds === undefined
      ? statsStudySeconds
      : Number(recordedStudySeconds);
    const statsAverageScore = stats.length
      ? stats.reduce((sum, item) => sum + (Number(item.AverageScore) || 0), 0) / stats.length
      : 0;
    const scoredAttemptPercentages = testAttempts
      .filter((attempt) => !['Pending', 'PendingReview', 'Draft'].includes(attempt.GradingStatus))
      .map((attempt) => {
        const score = Number(attempt.TotalScore) || 0;
        const maximum = Number(attempt.Exercises.MaxScore) || 10;
        const percentage = attempt.Exercises.Type === 'Quiz' && score > 10
          ? score
          : (score / maximum) * 100;
        return Math.min(Math.max(percentage, 0), 100);
      });
    const averageScore = scoredAttemptPercentages.length
      ? scoredAttemptPercentages.reduce((sum, score) => sum + score, 0) / scoredAttemptPercentages.length
      : statsAverageScore;
    const hasScoreData = scoredAttemptPercentages.length > 0 ||
      stats.some((item) => Number(item.AverageScore) > 0);
    const overallMastery = topicProgress.length
      ? topicProgress.reduce((sum, item) => sum + (Number(item.MasteryLevel) || 0), 0) / topicProgress.length
      : 0;
    const hasMasteryData = topicProgress.length > 0;

    const knowledgeMap = topicProgress.map((item) => {
      const score = Math.min(Math.max(Number(item.MasteryLevel) || 0, 0), 100);
      return {
        name: item.KnowledgeTopics?.TopicName || 'Uncategorized Topic',
        score: Number(score.toFixed(2)),
        color: score >= 70 ? 'bg-blue-600' : score >= 50 ? 'bg-amber-500' : 'bg-red-500',
        warning: score < 50 ? 'Cần luyện tập' : undefined
      };
    });

    let currentCourse = null;
    let learningPath = [];
    let learningPathTitle = null;
    let learningPathSource = null;
    let hasLearningActivity = false;
    let courseCompletion = null;

    if (activeEnrollment?.Courses) {
      const course = activeEnrollment.Courses;
      const [courseActivities, activePath, courseLearningActivityCount] = await Promise.all([
        prisma.learningActivities.findMany({
          where: {
            UserID: userId,
            CourseID: course.CourseID,
            IsCompleted: true,
            ActionType: 'LessonCompleted',
            LessonID: { not: null },
            Lessons: { Status: 'Published' }
          },
          select: { LessonID: true }
        }),
        prisma.learningPaths.findFirst({
          where: {
            UserID: userId,
            CourseID: course.CourseID,
            Status: 'Active'
          },
          orderBy: { CreatedAt: 'desc' },
          include: {
            AIGenerations: { select: { Status: true } },
            LearningPathItems: {
              orderBy: { OrderIndex: 'asc' },
              include: {
                Lessons: {
                  select: { LessonID: true, Title: true, Difficulty: true, DurationMinutes: true, Status: true }
                },
                Exercises: {
                  select: {
                    ExerciseID: true,
                    Title: true,
                    Type: true,
                    DifficultyLevel: true,
                    TimeLimitMinutes: true,
                    Lessons: { select: { Status: true } }
                  }
                }
              }
            }
          }
        }),
        prisma.learningActivities.count({
          where: {
            UserID: userId,
            CourseID: course.CourseID,
            OR: [
              { TimeSpentSeconds: { gt: 0 } },
              { LessonID: { not: null }, ActionType: 'LessonCompleted', IsCompleted: true },
              { ExerciseID: { not: null }, ActionType: { in: ['Submit Code', 'Submit Quiz'] } }
            ]
          }
        })
      ]);
      hasLearningActivity = courseLearningActivityCount > 0;

      const lessons = course.Chapters.flatMap((chapter) =>
        chapter.Lessons.map((lesson) => ({ ...lesson, chapterTitle: chapter.Title }))
      );
      const completedLessonIds = new Set(
        courseActivities
          .map((activity) => activity.LessonID)
          .filter((lessonId) => lessonId !== null)
      );
      const nextLesson = lessons.find((lesson) => !completedLessonIds.has(lesson.LessonID));
      const completedCourseLessons = lessons.filter((lesson) => completedLessonIds.has(lesson.LessonID)).length;

      currentCourse = {
        courseId: course.CourseID,
        courseName: course.Title,
        chapterInfo: nextLesson?.chapterTitle || (lessons.length ? 'Đã hoàn thành các bài học hiện có' : 'Khóa học chưa có bài học'),
        progressPercent: lessons.length
          ? Number(((completedCourseLessons / lessons.length) * 100).toFixed(1))
          : 0,
        completedLessons: completedCourseLessons,
        totalLessons: lessons.length,
        nextLessonId: nextLesson?.LessonID || null
      };

      courseCompletion = await evaluateCourseCompletion(prisma, userId, course.CourseID);
      currentCourse.completed = courseCompletion.completed;
      currentCourse.completedAt = courseCompletion.completedAt;
      currentCourse.courseCompletion = courseCompletion.requirements;

      if (activePath) {
        learningPathTitle = activePath.Title || 'Lộ trình học tập cá nhân hóa';
        learningPathSource = activePath.AIGenerations.Status === 'Fallback_Used' ? 'Fallback' : 'AI';
        learningPath = activePath.LearningPathItems
          .filter((item) =>
            (!item.Lessons || item.Lessons.Status === 'Published') &&
            (!item.Exercises?.Lessons || item.Exercises.Lessons.Status === 'Published')
          )
          .map((item) => {
          const lesson = item.Lessons;
          const exercise = item.Exercises;
          const isLesson = Boolean(lesson);
          const difficulty = isLesson
            ? lesson.Difficulty || 'Medium'
            : !exercise || exercise.DifficultyLevel <= 1
              ? 'Easy'
              : exercise.DifficultyLevel === 2
                ? 'Medium'
                : 'Hard';

          return {
            id: item.PathItemID,
            title: lesson?.Title || exercise?.Title || 'Nội dung học tập',
            difficulty,
            reason: item.RecommendationReason || 'Nội dung được đề xuất trong lộ trình học tập.',
            durationMinutes: lesson?.DurationMinutes || exercise?.TimeLimitMinutes || 0,
            isCompleted: item.IsCompleted,
            isLocked: false,
            targetType: isLesson ? 'Lesson' : exercise?.Type === 'Quiz' ? 'Quiz' : 'Exercise',
            targetId: lesson?.LessonID || exercise?.ExerciseID || null
          };
          });
        learningPath = learningPath.map((item, index) => ({
          ...item,
          isLocked: index > 0 && !learningPath[index - 1].isCompleted
        }));
      }
    }

    const dashboardData = {
      fullName: user?.FullName || 'Student',
      overallMastery: Number(overallMastery.toFixed(2)),
      hasMasteryData,
      totalLessonsLearned: new Set(completedLessonActivities.map((activity) => activity.LessonID)).size,
      avgScore: Number(averageScore.toFixed(2)),
      hasScoreData,
      studyTimeHours: Number((totalStudySeconds / 3600).toFixed(1)),
      hasStudyTimeData: totalStudySeconds > 0,
      hasLearningActivity,
      completedExercises: new Set(
        completedExerciseActivities
          .map((activity) => activity.ExerciseID)
          .filter((exerciseId) => exerciseId !== null)
      ).size,
      notificationCount: unreadNotifications || 0,
      availableCourses: availableEnrollments.map((enrollment) => ({
        id: enrollment.CourseID,
        title: enrollment.Courses.Title,
        completed: completedCourseIds.has(enrollment.CourseID)
      })),
      completedCourses: availableEnrollments
        .filter((enrollment) => completedCourseIds.has(enrollment.CourseID))
        .map((enrollment) => ({ id: enrollment.CourseID, title: enrollment.Courses.Title })),
      completedCoursesCount: completedCourseIds.size,
      currentCourse,
      learningPath,
      learningPathTitle,
      learningPathSource,
      learningPathStatus: learningPath.length ? 'ready' : 'not_created',
      aiInsight: buildDashboardInsight({
        currentCourse,
        knowledgeMap,
        avgScore: Number(averageScore.toFixed(2)),
        hasScoreData,
        totalStudySeconds
      }),
      knowledgeMap
    };

    return res.status(200).json({ success: true, data: dashboardData });
  } catch (error) {
    console.error('Lỗi lấy data Dashboard:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

// Lấy dữ liệu chi tiết Khóa học đang học

module.exports = { getDashboardData };
