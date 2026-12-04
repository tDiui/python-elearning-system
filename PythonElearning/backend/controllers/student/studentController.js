const { PrismaClient, Prisma } = require('@prisma/client');
const fs = require('fs');
const prisma = new PrismaClient();
const { updateTopicProgress } = require('../../services/learningProgressService');
const { getLessonSlidePath } = require('../../utils/lessonSlides');
const { evaluateCourseCompletion, getCompletedCourseIds, syncCourseCompletion } = require('../../utils/courseCompletion');

const getUploadedSlideAsset = (slideUrl) => {
  if (typeof slideUrl !== 'string') return null;
  try {
    const url = new URL(slideUrl, 'http://localhost');
    const asset = url.searchParams.get('asset');
    return url.pathname.endsWith('/slides/pdf') && asset && /^[a-f0-9-]{36}\.(ppt|pptx)$/.test(asset)
      ? asset
      : null;
  } catch {
    return null;
  }
};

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
      .filter((attempt) => !['Pending', 'Draft'].includes(attempt.GradingStatus))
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
// GET: LẤY DỮ LIỆU CHI TIẾT KHÓA HỌC MÀ SINH VIÊN ĐANG HỌC
const getCourseData = async (req, res) => {
  try {
    const studentId = req.user.userId;
    const requestedCourseId = Number.parseInt(req.query.courseId, 10);
    if (req.query.courseId && (!Number.isInteger(requestedCourseId) || requestedCourseId <= 0)) {
      return res.status(400).json({ success: false, message: 'ID khóa học không hợp lệ.' });
    }

    const activeEnrollments = await prisma.enrollments.findMany({
      where: {
        UserID: studentId,
        Status: 'Active',
        Courses: { Status: 'Published' }
      },
      orderBy: { EnrolledAt: 'asc' },
      select: {
        CourseID: true,
        Courses: {
          select: {
            CourseID: true,
            Title: true,
            Categories: { select: { CategoryName: true } }
          }
        }
      }
    });
    const availableCourses = activeEnrollments.map(enrollment => ({
      id: enrollment.Courses.CourseID,
      title: enrollment.Courses.Title,
      category: enrollment.Courses.Categories?.CategoryName || 'Chưa phân loại'
    }));
    const selectedCourseId = requestedCourseId || activeEnrollments[0]?.CourseID;

    if (!selectedCourseId || !activeEnrollments.some(enrollment => enrollment.CourseID === selectedCourseId)) {
      return res.status(200).json({ success: true, data: null, availableCourses });
    }

    const activeEnrollment = await prisma.enrollments.findFirst({
      where: {
        UserID: studentId,
        CourseID: selectedCourseId,
        Status: 'Active',
        Courses: { Status: 'Published' }
      },
      include: {
        Courses: {
          include: {
            Users: { select: { FullName: true, Email: true } },
            Categories: { select: { CategoryName: true } },
            Chapters: {
              orderBy: { OrderIndex: 'asc' },
              include: {
                Lessons: {
                  where: { Status: 'Published' },
                  orderBy: { OrderIndex: 'asc' },
                  select: { LessonID: true, Title: true, DurationMinutes: true }
                }
              }
            }
          }
        }
      }
    });
    if (!activeEnrollment?.Courses) {
      return res.status(200).json({ success: true, data: null, availableCourses });
    }

    const course = activeEnrollment.Courses;
    const allLessons = course.Chapters.flatMap(chapter => chapter.Lessons);
    const completedActivities = allLessons.length
      ? await prisma.learningActivities.findMany({
          where: {
            UserID: studentId,
            CourseID: course.CourseID,
            IsCompleted: true,
            ActionType: 'LessonCompleted',
            LessonID: { in: allLessons.map(lesson => lesson.LessonID) }
          },
          select: { LessonID: true }
        })
      : [];
    const completedLessonIds = new Set(completedActivities.map(activity => activity.LessonID));
    const firstIncompleteId = allLessons.find(lesson => !completedLessonIds.has(lesson.LessonID))?.LessonID;
    const completedCount = completedLessonIds.size;
    const totalLessons = allLessons.length;
    const progressPercent = totalLessons ? Math.round((completedCount / totalLessons) * 100) : 0;

    const chaptersFormatted = course.Chapters.map(chapter => {
      const lessons = chapter.Lessons.map(lesson => ({
        id: lesson.LessonID,
        title: lesson.Title,
        duration: lesson.DurationMinutes ? `${lesson.DurationMinutes} phút` : 'Chưa đặt thời lượng',
        status: completedLessonIds.has(lesson.LessonID)
          ? 'completed'
          : lesson.LessonID === firstIncompleteId ? 'in-progress' : 'not-started'
      }));
      const chapterCompletedCount = lessons.filter(lesson => lesson.status === 'completed').length;
      return {
        id: chapter.ChapterID,
        title: chapter.Title,
        completedLessons: chapterCompletedCount,
        totalLessons: lessons.length,
        status: lessons.length > 0 && chapterCompletedCount === lessons.length
          ? 'completed'
          : lessons.some(lesson => lesson.status === 'in-progress') ? 'in-progress' : 'not-started',
        lessons
      };
    });

    const nextLesson = allLessons.find(lesson => lesson.LessonID === firstIncompleteId);
    const completion = await evaluateCourseCompletion(prisma, studentId, course.CourseID);
    const courseData = {
      id: course.CourseID,
      title: course.Title,
      category: course.Categories?.CategoryName || 'Chưa phân loại',
      description: course.Description || "Mô tả khóa học đang được cập nhật...",
      instructorName: course.Users?.FullName || course.Users?.Email || "Chưa cập nhật",
      instructorAvatar: (course.Users?.FullName || course.Users?.Email || "GV").substring(0, 2).toUpperCase(),
      totalLessons: totalLessons,
      totalExercises: completion.requirements.exercises.total,
      totalQuizzes: completion.requirements.quizzes.total,
      completed: completion.completed,
      completedAt: completion.completedAt,
      courseCompletion: completion.requirements,
      totalHours: String(Math.max(1, Math.ceil(allLessons.reduce((total, lesson) => total + (lesson.DurationMinutes || 0), 0) / 60))),
      availableCourses,
      progressPercent,
      completedCount,
      inProgressCount: firstIncompleteId ? 1 : 0,
      remainingCount: Math.max(0, totalLessons - completedCount - (firstIncompleteId ? 1 : 0)),
      nextLesson: nextLesson ? {
        id: nextLesson.LessonID,
        chapterName: course.Chapters.find(chapter => chapter.Lessons.some(lesson => lesson.LessonID === nextLesson.LessonID))?.Title || '',
        lessonName: nextLesson.Title,
        duration: nextLesson.DurationMinutes ? `${nextLesson.DurationMinutes} phút` : 'Chưa đặt thời lượng'
      } : null,
      chapters: chaptersFormatted
    };

    res.status(200).json({ success: true, data: courseData });
  } catch (error) {
    console.error('Lỗi lấy data Course:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

// Lấy dữ liệu Hồ sơ năng lực học tập
const getProfileData = async (req, res) => {
  try {
    const userId = req.user.userId;
    const [topicProgress, learningStats, activities, completedCourseIds] = await Promise.all([
      prisma.studentTopicProgress.findMany({
        where: { UserID: userId },
        include: {
          KnowledgeTopics: {
            select: { TopicName: true }
          }
        },
        orderBy: { LastUpdated: 'desc' }
      }),
      prisma.studentLearningStats.findMany({
        where: { UserID: userId },
        select: { TotalTimeSpentSeconds: true, AverageScore: true }
      }),
      prisma.learningActivities.findMany({
        where: {
          UserID: userId,
          CreatedAt: { gte: new Date(Date.now() - 365 * 24 * 60 * 60 * 1000) }
        },
        orderBy: { CreatedAt: 'desc' },
        take: 5000,
        select: { CreatedAt: true, TimeSpentSeconds: true, Score: true }
      }),
      getCompletedCourseIds(prisma, userId)
    ]);

    const average = (values) => values.length
      ? values.reduce((sum, value) => sum + value, 0) / values.length
      : 0;
    const toDateKey = (date) => {
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    };

    const overallMastery = average(topicProgress.map((item) => Number(item.MasteryLevel) || 0));
    const recordedScores = activities
      .filter((activity) => activity.Score !== null)
      .map((activity) => Number(activity.Score) || 0);
    const statsAverageScore = average(learningStats.map((item) => Number(item.AverageScore) || 0));
    const avgScore = statsAverageScore || average(recordedScores);
    const statsStudySeconds = learningStats.reduce(
      (sum, item) => sum + (Number(item.TotalTimeSpentSeconds) || 0),
      0
    );
    const totalStudySeconds = statsStudySeconds || activities.reduce(
      (sum, activity) => sum + (Number(activity.TimeSpentSeconds) || 0),
      0
    );
    const studyDays = new Set(activities.map((activity) => toDateKey(activity.CreatedAt)));
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const todayKey = toDateKey(today);
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayKey = toDateKey(yesterday);
    let streak = 0;
    const streakStart = studyDays.has(todayKey)
      ? today
      : studyDays.has(yesterdayKey)
        ? yesterday
        : null;

    if (streakStart) {
      const cursor = new Date(streakStart);
      while (studyDays.has(toDateKey(cursor))) {
        streak++;
        cursor.setDate(cursor.getDate() - 1);
      }
    }

    const thirtyDaysAgo = new Date(today);
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 29);
    const activeStudyDays = [...studyDays].filter((dateKey) => {
      const [year, month, day] = dateKey.split('-').map(Number);
      const activityDate = new Date(year, month - 1, day);
      return activityDate >= thirtyDaysAgo && activityDate <= today;
    }).length;
    const studyConsistency = Math.round((activeStudyDays / 30) * 100);

    const knowledgeMastery = topicProgress.map((item) => {
      const score = Math.min(Math.max(Number(item.MasteryLevel) || 0, 0), 100);
      const status = score >= 80
        ? 'Thành thạo'
        : score >= 50
          ? 'Đang tiến bộ'
          : 'Cần luyện tập';

      return {
        name: item.KnowledgeTopics.TopicName,
        score: Number(score.toFixed(2)),
        status,
        trend: 'Mức hiện tại'
      };
    });
    const strengths = knowledgeMastery
      .filter((item) => item.score >= 80)
      .map(({ name, score }) => ({ name, score }));
    const weaknesses = knowledgeMastery
      .filter((item) => item.score < 60)
      .map((item) => ({
        name: item.name,
        suggestion: item.score === 0
          ? 'Hãy bắt đầu học các bài thuộc chủ đề này để hệ thống ghi nhận tiến độ.'
          : 'Nên ôn lại bài học và làm thêm bài tập thuộc chủ đề này.'
      }));
    const studyHours = totalStudySeconds / 3600;
    const totalStudyTime = studyHours >= 1
      ? `${Number(studyHours.toFixed(1))} giờ`
      : `${Math.round(totalStudySeconds / 60)} phút`;

    const profileData = {
      coursesCompleted: completedCourseIds.size,
      overallMastery: Number(overallMastery.toFixed(2)),
      masteryLevel: overallMastery >= 80
        ? 'Thành thạo'
        : overallMastery >= 50
          ? 'Đang tiến bộ'
          : topicProgress.length > 0
            ? 'Cần luyện tập'
            : 'Chưa có dữ liệu',
      avgScore: Number(avgScore.toFixed(2)),
      avgScoreStatus: learningStats.length || recordedScores.length
        ? 'Điểm trung bình từ dữ liệu đã ghi nhận'
        : 'Chưa có điểm được ghi nhận',
      studyConsistency,
      consistencyFreq: `${activeStudyDays}/30 ngày có hoạt động`,
      totalStudyTime,
      studyTimePeriod: totalStudySeconds > 0 ? 'Tổng thời gian đã ghi nhận' : 'Chưa có thời gian được ghi nhận',
      streak,
      streakStatus: streak > 0 ? 'Ngày học liên tiếp hiện tại' : 'Chưa có chuỗi ngày học liên tiếp',
      knowledgeMastery,
      strengths,
      weaknesses
    };

    return res.status(200).json({ success: true, data: profileData });
  } catch (error) {
    console.error('Lỗi lấy data Profile:', error);
    return res.status(500).json({ success: false, message: 'Không thể tải hồ sơ năng lực học tập.' });
  }
};

// Lấy chi tiết bài học đang học
// Lấy chi tiết bài học đang học
const getLessonDetail = async (req, res) => {
  try {
    const lessonId = parseInt(req.query.id);
    
    if (!lessonId) {
      return res.status(400).json({ success: false, message: 'Thiếu ID bài học' });
    }

    // Kéo dữ liệu Lesson kèm theo Chapter và Exercises (Bài tập liên quan)
    const lesson = await prisma.lessons.findUnique({
      where: { LessonID: lessonId },
      include: {
        Chapters: { 
          select: {
            CourseID: true,
            Title: true,
            Courses: { select: { Status: true } }
          }
        },
        Exercises: { // Kéo danh sách bài tập dựa vào LessonID
          select: {
            ExerciseID: true,
            Title: true,
            DifficultyLevel: true, 
            TimeLimitMinutes: true
          }
        }
      }
    });

    if (!lesson) {
      return res.status(404).json({ success: false, message: 'Bài học không tồn tại' });
    }
    if (lesson.Status !== 'Published') {
      return res.status(404).json({ success: false, message: 'Bài học này chưa được giảng viên xuất bản.' });
    }
    const courseId = lesson.Chapters?.CourseID;
    if (lesson.Chapters?.Courses?.Status !== 'Published') {
      return res.status(404).json({ success: false, message: 'Khóa học này hiện không khả dụng.' });
    }
    const enrollment = await prisma.enrollments.findUnique({
      where: { UserID_CourseID: { UserID: req.user.userId, CourseID: courseId } },
      select: { Status: true }
    });
    if (enrollment?.Status !== 'Active') {
      return res.status(403).json({ success: false, message: 'Bạn cần có ghi danh đã được duyệt để xem bài học.' });
    }

    const data = {
      id: lesson.LessonID,
      courseId,
      title: lesson.Title,
      chapter: lesson.Chapters?.Title || "Chưa có chương",
      duration: lesson.DurationMinutes,
      difficulty: lesson.Difficulty || "Beginner",
      hasVideo: lesson.HasVideo,
      videoUrl: lesson.VideoUrl,
      hasArticle: lesson.HasArticle,
      articleContent: lesson.ArticleContent,
      hasSlide: lesson.HasSlide,
      slideUrl: lesson.SlideUrl,
      slideOriginalUrl: getUploadedSlideAsset(lesson.SlideUrl)
        ? `/api/student/lesson/${lesson.LessonID}/slides/original?asset=${encodeURIComponent(getUploadedSlideAsset(lesson.SlideUrl))}`
        : null,
      // Đọc đúng tên cột trong file SQL của bạn:
      objectives: lesson.Objectives, 
      codeExample: lesson.CodeExample,
      // Map dữ liệu bài tập liên kết
      exercises: lesson.Exercises.map(ex => ({
        id: ex.ExerciseID,
        title: ex.Title,
        difficultyLevel: ex.DifficultyLevel, // SQL lưu kiểu số int
        timeLimit: ex.TimeLimitMinutes
      }))
    };

    res.status(200).json({ success: true, data });
  } catch (error) {
    console.error('Lỗi lấy chi tiết bài học:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

const getStudentLessonSlide = async (req, res) => {
  try {
    const lessonId = Number.parseInt(req.params.id, 10);
    const { format } = req.params;
    const asset = typeof req.query.asset === 'string' ? req.query.asset : '';
    if (!Number.isInteger(lessonId) || lessonId <= 0 || !['pdf', 'original'].includes(format)) {
      return res.status(400).json({ success: false, message: 'Yêu cầu tệp slide không hợp lệ.' });
    }

    const lesson = await prisma.lessons.findUnique({
      where: { LessonID: lessonId },
      select: {
        Status: true,
        HasSlide: true,
        SlideUrl: true,
        Chapters: {
          select: {
            CourseID: true,
            Courses: { select: { Status: true } }
          }
        }
      }
    });
    if (!lesson || lesson.Status !== 'Published' || lesson.Chapters.Courses.Status !== 'Published') {
      return res.status(404).json({ success: false, message: 'Bài học không khả dụng.' });
    }
    const enrollment = await prisma.enrollments.findUnique({
      where: {
        UserID_CourseID: {
          UserID: req.user.userId,
          CourseID: lesson.Chapters.CourseID
        }
      },
      select: { Status: true }
    });
    if (enrollment?.Status !== 'Active') {
      return res.status(403).json({ success: false, message: 'Bạn cần có ghi danh đã được duyệt để xem slide.' });
    }
    if (!lesson.HasSlide || getUploadedSlideAsset(lesson.SlideUrl) !== asset) {
      return res.status(404).json({ success: false, message: 'Tệp slide không tồn tại.' });
    }

    const filePath = getLessonSlidePath(lessonId, asset, format);
    await fs.promises.access(filePath, fs.constants.R_OK);
    res.setHeader('Cache-Control', 'private, no-store');
    if (format === 'pdf') {
      res.type('application/pdf');
      res.setHeader('Content-Disposition', 'inline; filename="lesson-slide.pdf"');
    } else {
      res.type(asset.endsWith('.pptx') ? 'application/vnd.openxmlformats-officedocument.presentationml.presentation' : 'application/vnd.ms-powerpoint');
      res.setHeader('Content-Disposition', `attachment; filename="lesson-slide${asset.endsWith('.pptx') ? '.pptx' : '.ppt'}"`);
    }
    return res.sendFile(filePath);
  } catch (error) {
    if (error.code === 'ENOENT') return res.status(404).json({ success: false, message: 'Tệp slide chưa được tạo hoặc đã bị xóa.' });
    console.error('Lỗi đọc slide học viên:', error);
    return res.status(500).json({ success: false, message: 'Không thể mở tệp slide.' });
  }
};

// ==============================================================
// CÁC API MỚI CHO TÍNH NĂNG KHÁM PHÁ & ĐĂNG KÝ
// ==============================================================

// GET: LẤY DỮ LIỆU KHÁM PHÁ (GIẢNG VIÊN & KHÓA HỌC)
const getExploreData = async (req, res) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const categoryId = req.query.categoryId ? Number.parseInt(req.query.categoryId, 10) : null;
    const instructorId = req.query.instructorId ? Number.parseInt(req.query.instructorId, 10) : null;
    if (
      (req.query.categoryId && (!Number.isInteger(categoryId) || categoryId <= 0)) ||
      (req.query.instructorId && (!Number.isInteger(instructorId) || instructorId <= 0))
    ) {
      return res.status(400).json({ success: false, message: 'Bộ lọc khóa học không hợp lệ.' });
    }

    const courseWhere = {
      Status: 'Published',
      ...(categoryId ? { CategoryID: categoryId } : {}),
      ...(instructorId ? { InstructorID: instructorId } : {}),
      ...(search ? {
        OR: [
          { Title: { contains: search } },
          { Description: { contains: search } },
          { Users: { FullName: { contains: search } } },
          { Categories: { CategoryName: { contains: search } } },
          { KnowledgeTopics: { some: { TopicName: { contains: search } } } }
        ]
      } : {})
    };

    const instructors = await prisma.users.findMany({
      where: {
        Roles: { RoleName: { in: ['Teacher', 'Giảng viên', 'Instructor'] } },
        Courses: { some: { Status: 'Published' } }
      },
      select: {
        UserID: true,
        Email: true,
        FullName: true,
        _count: { select: { Courses: { where: { Status: 'Published' } } } }
      }
    });

    const [courses, categories] = await Promise.all([
      prisma.courses.findMany({
        where: courseWhere,
        orderBy: { CreatedAt: 'desc' },
        include: {
          Users: { select: { FullName: true, Email: true } },
          Categories: { select: { CategoryID: true, CategoryName: true } },
          _count: { select: { Chapters: true } }
        }
      }),
      prisma.categories.findMany({
        where: { Courses: { some: { Status: 'Published' } } },
        orderBy: { CategoryName: 'asc' },
        select: { CategoryID: true, CategoryName: true }
      })
    ]);

    res.status(200).json({
      success: true,
      data: {
        instructors: instructors.map(inst => ({
          id: inst.UserID,
          name: inst.FullName || inst.Email,
          courseCount: inst._count.Courses,
          title: 'Giảng viên',
          description: ''
        })),
        courses: courses.map(course => ({
          id: course.CourseID,
          title: course.Title,
          description: course.Description,
          instructor: course.Users?.FullName || course.Users?.Email || 'Chưa cập nhật',
          instructorId: course.InstructorID,
          category: course.Categories?.CategoryName || 'Chưa phân loại',
          categoryId: course.Categories?.CategoryID,
          chapterCount: course._count.Chapters
        })),
        categories
      }
    });
  } catch (error) {
    console.error('Lỗi lấy dữ liệu Explore:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

const getExploreCourseDetail = async (req, res) => {
  try {
    const courseId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(courseId) || courseId <= 0) {
      return res.status(400).json({ success: false, message: 'ID khóa học không hợp lệ.' });
    }

    const course = await prisma.courses.findFirst({
      where: { CourseID: courseId, Status: 'Published' },
      include: {
        Users: { select: { FullName: true, Email: true } },
        Categories: { select: { CategoryName: true } },
        Chapters: {
          orderBy: { OrderIndex: 'asc' },
          include: {
            Lessons: {
              where: { Status: 'Published' },
              orderBy: { OrderIndex: 'asc' },
              select: { LessonID: true, Title: true, DurationMinutes: true }
            }
          }
        }
      }
    });
    if (!course) return res.status(404).json({ success: false, message: 'Không tìm thấy khóa học đang mở.' });
    return res.json({
      success: true,
      data: {
        id: course.CourseID,
        title: course.Title,
        description: course.Description || '',
        instructor: course.Users?.FullName || course.Users?.Email || 'Chưa cập nhật',
        category: course.Categories?.CategoryName || 'Chưa phân loại',
        chapters: course.Chapters.map(chapter => ({
          id: chapter.ChapterID,
          title: chapter.Title,
          lessons: chapter.Lessons.map(lesson => ({
            id: lesson.LessonID,
            courseId,
            title: lesson.Title,
            durationMinutes: lesson.DurationMinutes
          }))
        }))
      }
    });
  } catch (error) {
    console.error('Lỗi lấy chi tiết khóa học Explore:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

const getExploreEnrollmentStatus = async (req, res) => {
  try {
    const courseId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(courseId) || courseId <= 0) {
      return res.status(400).json({ success: false, message: 'ID khóa học không hợp lệ.' });
    }
    const course = await prisma.courses.findFirst({
      where: { CourseID: courseId, Status: 'Published' },
      select: { CourseID: true }
    });
    if (!course) return res.status(404).json({ success: false, message: 'Không tìm thấy khóa học đang mở.' });
    const enrollment = await prisma.enrollments.findUnique({
      where: { UserID_CourseID: { UserID: req.user.userId, CourseID: courseId } },
      select: { Status: true }
    });
    return res.json({ success: true, data: { status: enrollment?.Status || null } });
  } catch (error) {
    console.error('Lỗi kiểm tra ghi danh khóa học:', error);
    return res.status(500).json({ success: false, message: 'Không thể kiểm tra trạng thái ghi danh.' });
  }
};

const getEnrolledLesson = async (lessonId, userId) => {
  const lesson = await prisma.lessons.findUnique({
    where: { LessonID: lessonId },
    select: {
      LessonID: true,
      ChapterID: true,
      Status: true,
      Chapters: {
        select: {
          CourseID: true,
          Courses: { select: { Status: true } }
        }
      }
    }
  });
  if (!lesson || lesson.Status !== 'Published' || lesson.Chapters?.Courses?.Status !== 'Published') return null;

  const enrollment = await prisma.enrollments.findUnique({
    where: {
      UserID_CourseID: {
        UserID: userId,
        CourseID: lesson.Chapters.CourseID
      }
    },
    select: { Status: true }
  });
  return enrollment?.Status === 'Active' ? lesson : null;
};

const recordLessonTime = async (req, res) => {
  try {
    const lessonId = Number.parseInt(req.params.id, 10);
    const seconds = req.body?.seconds;
    if (!Number.isInteger(lessonId) || lessonId <= 0 || !Number.isInteger(seconds) || seconds < 1 || seconds > 300) {
      return res.status(400).json({ success: false, message: 'Dữ liệu thời gian học không hợp lệ.' });
    }

    const lesson = await getEnrolledLesson(lessonId, req.user.userId);
    if (!lesson) return res.status(403).json({ success: false, message: 'Bạn không có quyền ghi nhận tiến độ bài học này.' });

    const courseId = lesson.Chapters.CourseID;
    await prisma.$transaction(async (tx) => {
      await tx.learningActivities.create({
        data: {
          UserID: req.user.userId,
          CourseID: courseId,
          LessonID: lessonId,
          ActionType: 'LessonProgress',
          TimeSpentSeconds: seconds,
          IsCompleted: false
        }
      });
      await tx.studentLearningStats.upsert({
        where: { UserID_CourseID: { UserID: req.user.userId, CourseID: courseId } },
        create: {
          UserID: req.user.userId,
          CourseID: courseId,
          TotalTimeSpentSeconds: seconds,
          LastActive: new Date()
        },
        update: {
          TotalTimeSpentSeconds: { increment: seconds },
          LastActive: new Date()
        }
      });
    });

    return res.json({ success: true, message: 'Đã lưu thời gian học.' });
  } catch (error) {
    console.error('Lỗi ghi nhận thời gian học:', error);
    return res.status(500).json({ success: false, message: 'Không thể lưu thời gian học lúc này.' });
  }
};

const completeLesson = async (req, res) => {
  try {
    const lessonId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(lessonId) || lessonId <= 0) {
      return res.status(400).json({ success: false, message: 'ID bài học không hợp lệ.' });
    }

    const lesson = await getEnrolledLesson(lessonId, req.user.userId);
    if (!lesson) return res.status(403).json({ success: false, message: 'Bạn không có quyền hoàn thành bài học này.' });

    const courseId = lesson.Chapters.CourseID;
    const progress = await prisma.$transaction(async (tx) => {
      await tx.learningActivities.create({
        data: {
          UserID: req.user.userId,
          CourseID: courseId,
          LessonID: lessonId,
          ActionType: 'LessonCompleted',
          IsCompleted: true
        }
      });
      await tx.learningPathItems.updateMany({
        where: {
          TargetLessonID: lessonId,
          LearningPaths: {
            is: { UserID: req.user.userId, CourseID: courseId, Status: 'Active' }
          }
        },
        data: { IsCompleted: true }
      });
      const [courseLessons, completedActivities] = await Promise.all([
        tx.lessons.findMany({
          where: { Chapters: { CourseID: courseId }, Status: 'Published' },
          select: { LessonID: true }
        }),
        tx.learningActivities.findMany({
          where: {
            UserID: req.user.userId,
            CourseID: courseId,
            IsCompleted: true,
            ActionType: 'LessonCompleted',
            LessonID: { not: null }
          },
          select: { LessonID: true }
        })
      ]);
      const lessonIds = new Set(courseLessons.map(item => item.LessonID));
      const completedLessonIds = new Set(
        completedActivities
          .map(activity => activity.LessonID)
          .filter(id => id !== null && lessonIds.has(id))
      );
      const progressPercent = lessonIds.size
        ? Number(((completedLessonIds.size / lessonIds.size) * 100).toFixed(2))
        : 0;
      await tx.enrollments.update({
        where: { UserID_CourseID: { UserID: req.user.userId, CourseID: courseId } },
        data: { ProgressPercent: progressPercent }
      });
      return {
        progressPercent,
        completedCount: completedLessonIds.size,
        totalLessons: lessonIds.size
      };
    });

    const courseCompletion = await syncCourseCompletion(prisma, req.user.userId, courseId);
    return res.json({
      success: true,
      message: 'Đã đánh dấu bài học hoàn thành.',
      data: { ...progress, courseCompletion }
    });
  } catch (error) {
    console.error('Lỗi hoàn thành bài học:', error);
    return res.status(500).json({ success: false, message: 'Không thể cập nhật tiến độ bài học lúc này.' });
  }
};

// POST: SINH VIÊN GỬI YÊU CẦU ĐĂNG KÝ KHÓA HỌC
const enrollCourse = async (req, res) => {
  try {
    const studentId = req.user.userId;
    const courseId = req.body?.courseId;
    const parsedCourseId = Number.parseInt(courseId, 10);
    if (!Number.isInteger(parsedCourseId) || parsedCourseId <= 0) {
      return res.status(400).json({ success: false, message: 'ID khóa học không hợp lệ.' });
    }

    const course = await prisma.courses.findUnique({
      where: { CourseID: parsedCourseId },
      select: { Status: true }
    });
    if (!course || course.Status !== 'Published') {
      return res.status(404).json({ success: false, message: 'Khóa học không tồn tại hoặc hiện không khả dụng.' });
    }

    const existingEnrollment = await prisma.enrollments.findFirst({
      where: { UserID: studentId, CourseID: parsedCourseId }
    });

    if (existingEnrollment) {
      return res.status(200).json({
        success: true,
        data: { status: existingEnrollment.Status },
        message: existingEnrollment.Status === 'Pending'
          ? 'Bạn đã gửi yêu cầu và đang chờ giảng viên duyệt.'
          : existingEnrollment.Status === 'Active'
            ? 'Bạn đã được ghi danh vào khóa học này.'
            : 'Bạn đã có yêu cầu đăng ký khóa học này.'
      });
    }

    await prisma.enrollments.create({
      data: {
        UserID: studentId,
        CourseID: parsedCourseId,
        Status: 'Pending',
        ProgressPercent: 0
      }
    });

    res.status(201).json({
      success: true,
      data: { status: 'Pending' },
      message: 'Gửi yêu cầu đăng ký thành công! Vui lòng chờ giảng viên duyệt.'
    });
  } catch (error) {
    console.error('Lỗi đăng ký khóa học:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

// Lấy chi tiết bài tập
const getExerciseDetail = async (req, res) => {
  try {
    const exerciseId = parseInt(req.query.id);
    if (!exerciseId) return res.status(400).json({ success: false, message: 'Thiếu ID bài tập' });

    // Truy vấn bảng Exercises và kèm theo tên Topic (nếu có)
    const exercise = await prisma.exercises.findUnique({
      where: { ExerciseID: exerciseId },
      include: {
        KnowledgeTopics: {
          select: {
            TopicName: true,
            CourseID: true,
            Courses: { select: { Status: true, Title: true } }
          }
        },
        Lessons: {
          select: {
            Status: true,
            Title: true,
            Chapters: {
              select: {
                CourseID: true,
                Courses: { select: { Status: true, Title: true } }
              }
            }
          }
        }
      }
    });

    if (!exercise) return res.status(404).json({ success: false, message: 'Bài tập không tồn tại' });
    if (exercise.Lessons && exercise.Lessons.Status !== 'Published') {
      return res.status(404).json({ success: false, message: 'Bài học này chưa được giảng viên xuất bản.' });
    }
    const courseId = exercise.Lessons?.Chapters?.CourseID || exercise.KnowledgeTopics?.CourseID;
    const courseStatus = exercise.Lessons?.Chapters?.Courses?.Status || exercise.KnowledgeTopics?.Courses?.Status;
    if (courseId && courseStatus !== 'Published') {
      return res.status(404).json({ success: false, message: 'Khóa học này hiện không khả dụng.' });
    }
    if (courseId) {
      const enrollment = await prisma.enrollments.findUnique({
        where: { UserID_CourseID: { UserID: req.user.userId, CourseID: courseId } },
        select: { Status: true }
      });
      if (enrollment?.Status !== 'Active') {
        return res.status(403).json({ success: false, message: 'Bạn cần có ghi danh đã được duyệt để xem bài tập.' });
      }
    }

    // Parse TestCases JSON từ SQL Server (Giả định Giảng viên lưu dạng [{input: "...", expected: "..."}])
    let testCases = [];
    if (exercise.TestCases) {
      try { testCases = JSON.parse(exercise.TestCases); } catch (e) { console.error("Lỗi parse TestCases"); }
    }

    let practiceConfig = {};
    if (exercise.QuizConfig) {
      try {
        practiceConfig = JSON.parse(exercise.QuizConfig) || {};
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
      }
    }
    const subtype = ['code', 'multipleChoice', 'theory'].includes(practiceConfig.subtype)
      ? practiceConfig.subtype
      : 'code';
    const studentQuestions = Array.isArray(practiceConfig.questions)
      ? practiceConfig.questions.map((question) => ({
          id: String(question?.id ?? ''),
          text: typeof question?.text === 'string' ? question.text : '',
          points: Number(question?.points) || 0,
          options: Array.isArray(question?.options)
            ? question.options.map((option) => ({
                id: String(option?.id ?? ''),
                text: typeof option?.text === 'string' ? option.text : ''
              }))
            : []
        }))
      : [];

    const visibleTestCases = Array.isArray(testCases)
      ? testCases
          .filter((testCase) => testCase?.hidden !== true)
          .map((testCase) => ({
            input: typeof testCase?.input === 'string' ? testCase.input : '',
            expected: typeof testCase?.expected === 'string' ? testCase.expected : (typeof testCase?.expectedOutput === 'string' ? testCase.expectedOutput : ''),
            expectedOutput: typeof testCase?.expectedOutput === 'string' ? testCase.expectedOutput : (typeof testCase?.expected === 'string' ? testCase.expected : ''),
            hidden: testCase?.hidden === true
          }))
      : [];

    const data = {
      id: exercise.ExerciseID,
      courseId: exercise.Lessons?.Chapters?.CourseID || exercise.KnowledgeTopics?.CourseID || null,
      title: exercise.Title,
      topicName: exercise.KnowledgeTopics?.TopicName || "General",
      type: exercise.Type || "Exercise",
      subtype,
      questions: studentQuestions,
      difficultyLevel: exercise.DifficultyLevel,
      content: exercise.Content || "Đề bài đang cập nhật",
      description: exercise.Content || "Đề bài đang cập nhật",
      starterCode: exercise.StarterCode || "# Write your solution here\n\n",
      initialCode: exercise.StarterCode || "# Write your solution here\n\n",
      hints: exercise.Hints,
      maxScore: exercise.MaxScore || 10,
      lessonTitle: exercise.Lessons?.Title || '',
      courseTitle: exercise.Lessons?.Chapters?.Courses?.Title || exercise.KnowledgeTopics?.Courses?.Title || '',
      rubric: [],
      openAt: typeof practiceConfig.openAt === 'string' && practiceConfig.openAt ? practiceConfig.openAt : null,
      closeAt: typeof practiceConfig.closeAt === 'string' && practiceConfig.closeAt ? practiceConfig.closeAt : null,
      gradingMode: practiceConfig.gradingMode === 'manual' ? 'manual' : 'auto',
      testCases: visibleTestCases
    };

    res.status(200).json({ success: true, data });
  } catch (error) {
    console.error('Lỗi lấy bài tập:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

// Lấy toàn bộ danh sách bài tập cho trang Thư viện
const getAllExercises = async (req, res) => {
  try {
      const exercises = await prisma.exercises.findMany({
      where: {
        Type: 'Practice',
        OR: [
          {
            Lessons: {
              Status: 'Published',
              Chapters: {
                Courses: {
                  Status: 'Published',
                  Enrollments: { some: { UserID: req.user.userId, Status: 'Active' } }
                }
              }
            }
          },
          {
            Lessons: null,
            KnowledgeTopics: {
              Courses: {
                Status: 'Published',
                Enrollments: { some: { UserID: req.user.userId, Status: 'Active' } }
              }
            }
          },
          { Lessons: null, KnowledgeTopics: null }
        ]
      },
      include: {
        KnowledgeTopics: { select: { TopicName: true } }
      },
      orderBy: { DifficultyLevel: 'asc' } 
    });
    
    const data = exercises.map(ex => ({
      id: ex.ExerciseID,
      title: ex.Title,
      type: ex.Type || 'Coding',
      difficultyLevel: ex.DifficultyLevel,
      timeLimit: ex.TimeLimitMinutes,
      topicName: ex.KnowledgeTopics?.TopicName || 'General'
    }));

    res.status(200).json({ success: true, data });
  } catch (error) {
    console.error('Lỗi lấy danh sách bài tập:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

const getStudentQuizzes = async (req, res) => {
  try {
    const studentId = req.user.userId;
    const enrollments = await prisma.enrollments.findMany({
      where: {
        UserID: studentId,
        Status: 'Active',
        Courses: { Status: 'Published' }
      },
      select: { CourseID: true }
    });
    const courseIds = enrollments.map((enrollment) => enrollment.CourseID);

    if (!courseIds.length) {
      return res.status(200).json({ success: true, data: [] });
    }

    const quizzes = await prisma.exercises.findMany({
      where: {
        Type: 'Quiz',
        Status: 'Published',
        Lessons: {
          Status: 'Published',
          Chapters: {
            CourseID: { in: courseIds },
            Courses: { Status: 'Published' }
          }
        }
      },
      select: {
        ExerciseID: true,
        Title: true,
        TimeLimitMinutes: true,
        QuizConfig: true,
        Lessons: {
          select: {
            Chapters: {
              select: {
                Title: true,
                Courses: { select: { Title: true } }
              }
            }
          }
        }
      },
      orderBy: { ExerciseID: 'asc' }
    });

    const attempts = quizzes.length
      ? await prisma.testAttempts.findMany({
          where: {
            UserID: studentId,
            ExerciseID: { in: quizzes.map((quiz) => quiz.ExerciseID) }
          },
          select: { ExerciseID: true }
        })
      : [];
    const attemptsByQuiz = new Map();
    for (const attempt of attempts) {
      attemptsByQuiz.set(
        attempt.ExerciseID,
        (attemptsByQuiz.get(attempt.ExerciseID) || 0) + 1
      );
    }

    const data = quizzes.map((quiz) => {
      const config = quiz.QuizConfig ? JSON.parse(quiz.QuizConfig) : {};
      const questions = Array.isArray(config.questions) ? config.questions : [];
      const tags = Array.isArray(config.tags)
        ? config.tags.filter((tag) => typeof tag === 'string' && tag.trim())
        : [];

      return {
        id: quiz.ExerciseID,
        title: quiz.Title,
        courseName: quiz.Lessons?.Chapters?.Courses?.Title || '',
        chapterName: quiz.Lessons?.Chapters?.Title || '',
        tags,
        questionCount: questions.length,
        timeLimit: quiz.TimeLimitMinutes,
        passScore: typeof config.passScore === 'number' && Number.isFinite(config.passScore) ? config.passScore : null,
        maxScore: 10,
        attemptCount: attemptsByQuiz.get(quiz.ExerciseID) || 0,
        maxAttempts: (() => {
          const maxAttempts = Number(config.maxAttempts);
          return Number.isInteger(maxAttempts) && maxAttempts >= 0 ? maxAttempts : 0;
        })()
      };
    });

    res.status(200).json({ success: true, data });
  } catch (error) {
    console.error('Lỗi lấy danh sách bài kiểm tra học viên:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

const getStudentQuiz = async (req, res) => {
  try {
    const studentId = req.user.userId;
    const quizId = Number.parseInt(req.params.id, 10);

    if (!Number.isInteger(quizId) || quizId <= 0) {
      return res.status(400).json({ success: false, message: 'ID bài kiểm tra không hợp lệ' });
    }

    const enrollments = await prisma.enrollments.findMany({
      where: {
        UserID: studentId,
        Status: 'Active',
        Courses: { Status: 'Published' }
      },
      select: { CourseID: true }
    });
    const courseIds = enrollments.map((enrollment) => enrollment.CourseID);

    if (!courseIds.length) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy bài kiểm tra' });
    }

    const quiz = await prisma.exercises.findFirst({
      where: {
        ExerciseID: quizId,
        Type: 'Quiz',
        Status: 'Published',
        Lessons: {
          Status: 'Published',
          Chapters: {
            CourseID: { in: courseIds },
            Courses: { Status: 'Published' }
          }
        }
      },
      select: {
        ExerciseID: true,
        Title: true,
        TimeLimitMinutes: true,
        QuizConfig: true,
        Lessons: {
          select: {
            Chapters: {
              select: {
                Title: true,
                Courses: { select: { Title: true } }
              }
            }
          }
        }
      }
    });

    if (!quiz) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy bài kiểm tra' });
    }

    const config = quiz.QuizConfig ? JSON.parse(quiz.QuizConfig) : {};
    const questions = Array.isArray(config.questions) ? config.questions : [];
    const maxAttemptsValue = Number(config.maxAttempts);
    const maxAttempts = Number.isInteger(maxAttemptsValue) && maxAttemptsValue >= 0
      ? maxAttemptsValue
      : 0;
    const [attemptCount, lastAttempt] = await Promise.all([
      prisma.testAttempts.count({
        where: { ExerciseID: quizId, UserID: studentId }
      }),
      prisma.testAttempts.findFirst({
        where: { ExerciseID: quizId, UserID: studentId },
        orderBy: { StartTime: 'desc' },
        select: { AttemptID: true, TotalScore: true, GradingStatus: true, EndTime: true }
      })
    ]);
    const remainingAttempts = maxAttempts > 0 ? Math.max(0, maxAttempts - attemptCount) : null;
    const lastScore = Number(lastAttempt?.TotalScore) || 0;
    const gradingStatus = lastAttempt?.GradingStatus || 'Published';

    const openAt = typeof config.openAt === 'string' && config.openAt ? config.openAt : null;
    const closeAt = typeof config.closeAt === 'string' && config.closeAt ? config.closeAt : null;
    const gradingMode = config.gradingMode === 'manual' ? 'manual' : 'auto';
    const now = Date.now();
    if (openAt && now < new Date(openAt).getTime()) {
      return res.status(403).json({ success: false, message: 'Bài kiểm tra chưa đến thời gian mở. Vui lòng quay lại sau.', code: 'E1' });
    }
    if (closeAt && now > new Date(closeAt).getTime()) {
      return res.status(403).json({ success: false, message: 'Bài kiểm tra đã quá thời gian đóng.', code: 'E2' });
    }

    res.status(200).json({
      success: true,
      data: {
        id: quiz.ExerciseID,
        title: quiz.Title,
        courseName: quiz.Lessons?.Chapters?.Courses?.Title || '',
        chapterName: quiz.Lessons?.Chapters?.Title || '',
        timeLimit: quiz.TimeLimitMinutes,
        maxScore: 10,
        passScore: typeof config.passScore === 'number' && Number.isFinite(config.passScore) ? config.passScore : null,
        maxAttempts,
        attemptCount,
        remainingAttempts,
        openAt,
        closeAt,
        gradingMode,
        lastAttempt: lastAttempt ? {
          attemptId: lastAttempt.AttemptID,
          scoreEarned: lastScore,
          percentage: Math.min(Number(((lastScore / 10) * 100).toFixed(2)), 100),
          gradingStatus,
          submittedAt: lastAttempt.EndTime
        } : null,
        questions: questions.map((question) => ({
          id: String(question.id),
          type: question.type,
          text: question.text,
          points: Number(question.points) || 0,
          options: Array.isArray(question.options)
            ? question.options.map((option) => ({
                id: String(option.id),
                text: option.text
              }))
            : [],
          starterCode: question.type === 'code' && typeof question.starterCode === 'string' ? question.starterCode : undefined,
          testCases: question.type === 'code' && Array.isArray(question.testCases)
            ? question.testCases
                .filter((testCase) => testCase?.hidden !== true)
                .map((testCase) => ({
                  input: typeof testCase?.input === 'string' ? testCase.input : '',
                  expectedOutput: typeof testCase?.expected === 'string' ? testCase.expected : ''
                }))
            : []
        }))
      }
    });
  } catch (error) {
    console.error('Lỗi lấy chi tiết bài kiểm tra học viên:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

const submitStudentQuiz = async (req, res) => {
  try {
    const studentId = req.user.userId;
    const quizId = Number.parseInt(req.params.id, 10);
    const { answers } = req.body;

    if (!Number.isInteger(quizId) || quizId <= 0 || !Array.isArray(answers)) {
      return res.status(400).json({ success: false, message: 'Dữ liệu nộp bài không hợp lệ' });
    }

    const enrollments = await prisma.enrollments.findMany({
      where: {
        UserID: studentId,
        Status: 'Active',
        Courses: { Status: 'Published' }
      },
      select: { CourseID: true }
    });
    const courseIds = enrollments.map((enrollment) => enrollment.CourseID);

    const quiz = courseIds.length
      ? await prisma.exercises.findFirst({
          where: {
            ExerciseID: quizId,
            Type: 'Quiz',
            Status: 'Published',
            Lessons: {
              Status: 'Published',
              Chapters: {
                CourseID: { in: courseIds },
                Courses: { Status: 'Published' }
              }
            }
          },
          select: {
            ExerciseID: true,
            LessonID: true,
            TopicID: true,
            MaxScore: true,
            TimeLimitMinutes: true,
            QuizConfig: true,
            Lessons: {
              select: {
                Title: true,
                Chapters: { select: { CourseID: true, Title: true } },
                LessonTopics: { select: { TopicID: true } }
              }
            }
          }
        })
      : null;

    if (!quiz) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy bài kiểm tra' });
    }

    const config = quiz.QuizConfig ? JSON.parse(quiz.QuizConfig) : {};
    const questions = Array.isArray(config.questions) ? config.questions : [];
    const openAt = typeof config.openAt === 'string' && config.openAt ? config.openAt : null;
    const closeAt = typeof config.closeAt === 'string' && config.closeAt ? config.closeAt : null;
    const gradingMode = config.gradingMode === 'manual' ? 'manual' : 'auto';
    const now = Date.now();
    if (openAt && now < new Date(openAt).getTime()) {
      return res.status(403).json({ success: false, message: 'Bài kiểm tra chưa đến thời gian mở. Vui lòng quay lại sau.', code: 'E1' });
    }
    if (closeAt && now > new Date(closeAt).getTime()) {
      return res.status(403).json({ success: false, message: 'Bài kiểm tra đã quá thời gian đóng.', code: 'E2' });
    }

    if (!questions.length) {
      return res.status(409).json({ success: false, message: 'Bài kiểm tra chưa có câu hỏi' });
    }

    const maxAttemptsValue = Number(config.maxAttempts);
    const maxAttempts = Number.isInteger(maxAttemptsValue) && maxAttemptsValue >= 0
      ? maxAttemptsValue
      : 0;
    if (maxAttempts > 0) {
      const attemptCount = await prisma.testAttempts.count({
        where: { ExerciseID: quiz.ExerciseID, UserID: studentId }
      });
      if (attemptCount >= maxAttempts) {
        return res.status(403).json({
          success: false,
          message: `Bạn đã hết ${maxAttempts} lượt làm bài kiểm tra này`
        });
      }
    }

    const answersByQuestion = new Map(
      answers.map((answer) => [String(answer.questionId), answer.value])
    );
    const questionIds = questions.map((question) => String(question.id));

    if (
      answersByQuestion.size !== answers.length ||
      answersByQuestion.size !== questions.length ||
      questionIds.some((questionId) => !answersByQuestion.has(questionId)) ||
      new Set(questionIds).size !== questionIds.length
    ) {
      return res.status(400).json({ success: false, message: 'Vui lòng trả lời đầy đủ câu hỏi' });
    }

    let pointsEarned = 0;
    let totalPoints = 0;
    const gradedAnswers = [];

    for (const question of questions) {
      const answer = answersByQuestion.get(String(question.id));
      const points = Number(question.points);
      if (!Number.isFinite(points) || points < 0) {
        return res.status(409).json({ success: false, message: 'Cấu hình điểm của bài kiểm tra không hợp lệ' });
      }

      totalPoints += points;
      let isCorrect = false;
      let selectedAnswerContent = null;
      let codeTestResults = [];

      if (question.type === 'multipleChoice') {
        const selectedOption = answer === null
          ? null
          : Array.isArray(question.options)
          ? question.options.find((option) => String(option.id) === String(answer))
          : null;
        if (answer !== null && !selectedOption) {
          return res.status(400).json({ success: false, message: 'Đáp án gửi lên không hợp lệ' });
        }
        isCorrect = selectedOption?.isCorrect === true;
        selectedAnswerContent = selectedOption?.text ?? null;
      } else if (question.type === 'trueFalse') {
        if (answer !== null && typeof answer !== 'boolean') {
          return res.status(400).json({ success: false, message: 'Đáp án đúng/sai không hợp lệ' });
        }
        if (typeof question.correctAnswer !== 'boolean') {
          return res.status(400).json({ success: false, message: 'Đáp án đúng/sai không hợp lệ' });
        }
        isCorrect = answer === question.correctAnswer;
        selectedAnswerContent = answer;
      } else if (question.type === 'fillIn') {
        if (answer !== null && typeof answer !== 'string') {
          return res.status(400).json({ success: false, message: 'Đáp án điền vào không hợp lệ' });
        }
        if (typeof question.correctAnswer !== 'string') {
          return res.status(400).json({ success: false, message: 'Đáp án điền vào không hợp lệ' });
        }
        isCorrect = typeof answer === 'string' &&
          answer.trim().toLocaleLowerCase() === question.correctAnswer.trim().toLocaleLowerCase();
        selectedAnswerContent = answer;
      } else if (question.type === 'essay') {
        if (answer !== null && typeof answer !== 'string') {
          return res.status(400).json({ success: false, message: 'Câu trả lời tự luận không hợp lệ' });
        }
        selectedAnswerContent = answer;
      } else if (question.type === 'code') {
        if (typeof answer !== 'string' || !answer.trim()) {
          return res.status(400).json({ success: false, message: 'Vui lòng nhập code cho câu hỏi này' });
        }
        const serverTestCases = Array.isArray(question.testCases)
          ? question.testCases.map((testCase) => ({
              ...testCase,
              expected: typeof testCase?.expected === 'string'
                ? testCase.expected
                : typeof testCase?.expectedOutput === 'string'
                  ? testCase.expectedOutput
                  : ''
            }))
          : [];
        const results = await runPythonTests(answer, serverTestCases);
        codeTestResults = results.map((testCase, testCaseIndex) => ({
          input: typeof testCase?.input === 'string' ? testCase.input : '',
          expected: typeof testCase?.expected === 'string' ? testCase.expected : '',
          actual: typeof testCase?.actual === 'string' ? testCase.actual : '',
          status: typeof testCase?.status === 'string' ? testCase.status : testCase?.passed ? 'Pass' : 'Fail',
          passed: testCase?.passed === true,
          hidden: serverTestCases[testCaseIndex]?.hidden === true
        }));
        isCorrect = codeTestResults.length > 0 && codeTestResults.every((item) => item.passed);
        selectedAnswerContent = answer;
      } else {
        return res.status(409).json({ success: false, message: 'Bài kiểm tra có loại câu hỏi chưa được hỗ trợ' });
      }

      if (isCorrect) pointsEarned += points;
      gradedAnswers.push({
        question,
        answer,
        isCorrect,
        pointsEarned: isCorrect ? points : 0,
        selectedAnswerContent,
        codeTestResults
      });
    }

    if (totalPoints <= 0) {
      return res.status(409).json({ success: false, message: 'Bài kiểm tra chưa có tổng điểm hợp lệ' });
    }

    const percentage = Number(((pointsEarned / totalPoints) * 100).toFixed(2));
    const maxScore = 10;
    const scoreEarned = Number(((maxScore * percentage) / 100).toFixed(2));
    const hasEssay = gradedAnswers.some((item) => item.question.type === 'essay');
    const passScore = typeof config.passScore === 'number' && Number.isFinite(config.passScore)
      ? config.passScore
      : null;
    const isManualGrading = gradingMode === 'manual';
    const passed = isManualGrading ? null : (passScore !== null ? percentage >= passScore : false);
    const submittedAt = new Date();
    const courseId = quiz.Lessons?.Chapters?.CourseID;

    if (!courseId || !courseIds.includes(courseId)) {
      return res.status(409).json({ success: false, message: 'Không xác định được khóa học của bài kiểm tra' });
    }

    const createQuizAttempt = () => prisma.$transaction(async (tx) => {
      const activeAttempt = await tx.testAttempts.findFirst({
        where: { ExerciseID: quiz.ExerciseID, UserID: studentId, EndTime: null },
        orderBy: { AttemptID: 'desc' },
        select: { AttemptID: true, StartTime: true }
      });
      const timeLimitMinutes = Number(quiz.TimeLimitMinutes) || 0;
      if (timeLimitMinutes > 0 && activeAttempt?.StartTime) {
        const elapsedMs = submittedAt.getTime() - new Date(activeAttempt.StartTime).getTime();
        const graceMs = (timeLimitMinutes * 60 + 90) * 1000;
        if (elapsedMs > graceMs) {
          const timeoutError = new Error('Đã quá thời gian làm bài, hệ thống không thể ghi nhận lượt nộp này.');
          timeoutError.statusCode = 409;
          throw timeoutError;
        }
      }
      const attemptCount = await tx.testAttempts.count({
        where: { ExerciseID: quiz.ExerciseID, UserID: studentId }
      });
      if (maxAttempts > 0 && attemptCount >= maxAttempts) {
        const limitError = new Error(`Bạn đã hết ${maxAttempts} lượt làm bài kiểm tra này`);
        limitError.status = 403;
        throw limitError;
      }

      let topicId = quiz.TopicID || quiz.Lessons?.LessonTopics[0]?.TopicID;

      if (!topicId) {
        const topic = await tx.knowledgeTopics.findFirst({
          where: { CourseID: courseId },
          select: { TopicID: true }
        });
        topicId = topic?.TopicID;
      }

      if (!topicId) {
        const topic = await tx.knowledgeTopics.create({
          data: {
            CourseID: courseId,
            TopicName: (quiz.Lessons?.Chapters?.Title || 'General Programming').slice(0, 150),
            Description: quiz.Lessons?.Title || 'Chủ đề của bài kiểm tra'
          },
          select: { TopicID: true }
        });
        topicId = topic.TopicID;
      }

      const questionSubmissions = [];
      const usedQuestionIds = new Set();
      const questionRecords = await tx.testQuestions.findMany({
        where: { ExerciseID: quiz.ExerciseID },
        include: { Answers: { select: { AnswerID: true, Content: true, IsCorrect: true } } },
        orderBy: { QuestionID: 'asc' }
      });

      for (const item of gradedAnswers) {
        const question = item.question;
        const questionData = {
          Content: String(question.text || ''),
          QuestionType: question.type,
          Points: Number(question.points),
          TopicID: topicId
        };
        let databaseQuestion = questionRecords.find((record) =>
          !usedQuestionIds.has(record.QuestionID) &&
          record.Content === questionData.Content &&
          record.QuestionType === questionData.QuestionType &&
          Number(record.Points) === questionData.Points
        );

        if (!databaseQuestion) {
          databaseQuestion = await tx.testQuestions.create({
            data: {
              ExerciseID: quiz.ExerciseID,
              ...questionData
            },
            include: { Answers: { select: { AnswerID: true, Content: true, IsCorrect: true } } }
          });
          questionRecords.push(databaseQuestion);
        }
        usedQuestionIds.add(databaseQuestion.QuestionID);

        const answerEntries = question.type === 'multipleChoice'
          ? (Array.isArray(question.options) ? question.options : []).map((option) => ({
              key: String(option.id),
              content: String(option.text || ''),
              isCorrect: option.isCorrect === true
            }))
          : question.type === 'trueFalse'
            ? [
                { key: 'true', content: 'Đúng', isCorrect: question.correctAnswer === true },
                { key: 'false', content: 'Sai', isCorrect: question.correctAnswer === false }
              ]
            : question.type === 'fillIn'
              ? [{ key: 'correct', content: String(question.correctAnswer), isCorrect: true }]
              : [];
        const usedAnswerIds = new Set();
        const databaseAnswerIds = new Map();

        for (const entry of answerEntries) {
          let savedAnswer = databaseQuestion.Answers.find((existingAnswer) =>
            !usedAnswerIds.has(existingAnswer.AnswerID) &&
            existingAnswer.Content === entry.content &&
            existingAnswer.IsCorrect === entry.isCorrect
          );
          if (!savedAnswer) {
            savedAnswer = await tx.answers.create({
              data: {
                QuestionID: databaseQuestion.QuestionID,
                Content: entry.content,
                IsCorrect: entry.isCorrect
              },
              select: { AnswerID: true }
            });
            databaseQuestion.Answers.push({
              ...savedAnswer,
              Content: entry.content,
              IsCorrect: entry.isCorrect
            });
          }
          usedAnswerIds.add(savedAnswer.AnswerID);
          databaseAnswerIds.set(entry.key, savedAnswer.AnswerID);
        }

        let selectedAnswerId = null;
        if (question.type === 'multipleChoice' && item.answer !== null) {
          selectedAnswerId = databaseAnswerIds.get(String(item.answer));
        } else if (question.type === 'trueFalse' && item.answer !== null) {
          selectedAnswerId = databaseAnswerIds.get(String(item.answer));
        }

        questionSubmissions.push({
          QuestionID: databaseQuestion.QuestionID,
          SelectedAnswerID: selectedAnswerId || null,
          CodeSubmitted: JSON.stringify({
            question: String(question.text || ''),
            type: question.type,
            answer: item.selectedAnswerContent,
            testCases: question.type === 'code' ? item.codeTestResults : []
          }),
          IsCorrect: item.isCorrect,
          ScoreEarned: item.pointsEarned
        });
      }

      await tx.exercises.update({
        where: { ExerciseID: quiz.ExerciseID },
        data: { MaxScore: maxScore, TopicID: topicId }
      });

      const attempt = await tx.testAttempts.create({
        data: {
          UserID: studentId,
          ExerciseID: quiz.ExerciseID,
          StartTime: submittedAt,
          EndTime: submittedAt,
          TotalScore: scoreEarned,
          GradingStatus: isManualGrading || hasEssay ? 'PendingReview' : 'Published'
        }
      });

      for (const submission of questionSubmissions) {
        await tx.submissions.create({
          data: {
            AttemptID: attempt.AttemptID,
            ...submission
          }
        });
      }

      await tx.learningActivities.create({
        data: {
          UserID: studentId,
          CourseID: courseId,
          LessonID: quiz.LessonID,
          ExerciseID: quiz.ExerciseID,
          ActionType: 'Submit Quiz',
          TimeSpentSeconds: 0,
          Score: scoreEarned,
          IsCompleted: true,
          CreatedAt: submittedAt
        }
      });

      const scoredAnswers = gradedAnswers.filter((item) => item.question.type !== 'essay');
      const scoredPoints = scoredAnswers.reduce(
        (sum, item) => sum + Number(item.question.points),
        0
      );
      if (scoredAnswers.length > 0 && scoredPoints > 0) {
        const correctPoints = scoredAnswers.reduce(
          (sum, item) => sum + (item.isCorrect ? Number(item.question.points) : 0),
          0
        );
        const correctCount = scoredAnswers.filter((item) => item.isCorrect).length;
        await updateTopicProgress(tx, {
          userId: studentId,
          topicId,
          attempted: scoredAnswers.length,
          correct: correctCount,
          averageScore: (correctPoints / scoredPoints) * 100,
          attemptedAt: submittedAt
        });
      }

      await tx.learningPathItems.updateMany({
        where: {
          TargetExerciseID: quiz.ExerciseID,
          LearningPaths: {
            is: { UserID: studentId, CourseID: courseId, Status: 'Active' }
          }
        },
        data: { IsCompleted: true }
      });

      return attempt;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    let result;
    for (let retry = 0; retry < 3; retry += 1) {
      try {
        result = await createQuizAttempt();
        break;
      } catch (transactionError) {
        if (transactionError.code !== 'P2034' || retry === 2) throw transactionError;
      }
    }

    const courseCompletion = await syncCourseCompletion(prisma, studentId, courseId);
    const pendingReview = isManualGrading || hasEssay;
    res.status(200).json({
      success: true,
      data: {
        attemptId: result.AttemptID,
        pendingReview,
        gradingMode,
        gradingStatus: pendingReview ? 'PendingReview' : 'Published',
        ...(pendingReview ? {} : {
          pointsEarned,
          totalPoints,
          percentage,
          maxScore,
          scoreEarned,
          passScore,
          passed
        }),
        courseCompletion
      }
    });
  } catch (error) {
    if (error.status === 403) {
      return res.status(403).json({ success: false, message: error.message });
    }
    console.error('Lỗi nộp bài kiểm tra học viên:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

const getStudentResults = async (req, res) => {
  try {
    const studentId = req.user.userId;
    const exerciseId = Number.parseInt(req.query.exerciseId, 10);
    const where = { UserID: studentId };
    if (Number.isInteger(exerciseId) && exerciseId > 0) where.ExerciseID = exerciseId;

    const attempts = await prisma.testAttempts.findMany({
      where,
      include: {
        Exercises: {
          select: {
            ExerciseID: true,
            Title: true,
            Type: true,
            MaxScore: true,
            QuizConfig: true,
            Lessons: {
              select: {
                Title: true,
                Chapters: {
                  select: {
                    Title: true,
                    Courses: { select: { Title: true } }
                  }
                }
              }
            }
          }
        },
        Submissions: { select: { IsCorrect: true } }
      },
      orderBy: { StartTime: 'desc' }
    });

    const results = attempts.map((attempt) => {
      const exercise = attempt.Exercises;
      const isQuiz = exercise.Type === 'Quiz';
      const gradingStatus = isQuiz ? attempt.GradingStatus : null;
      const awaitingEssayGrade = isQuiz && ['Pending', 'Draft'].includes(gradingStatus);
      const configuredMaxScore = Number(exercise.MaxScore) || 10;
      const rawScore = Number(attempt.TotalScore) || 0;
      const isLegacyHundredPointQuiz = isQuiz && rawScore > 10;
      const maxScore = isQuiz ? 10 : configuredMaxScore;
      const score = awaitingEssayGrade ? null : isLegacyHundredPointQuiz
        ? Number((rawScore / 10).toFixed(2))
        : rawScore;
      const percentage = awaitingEssayGrade ? null : isLegacyHundredPointQuiz
        ? Math.min(rawScore, 100)
        : maxScore > 0
          ? Math.min(Number(((score / maxScore) * 100).toFixed(2)), 100)
          : 0;
      let passed = null;

      if (awaitingEssayGrade) {
        passed = null;
      } else if (isQuiz) {
        const config = exercise.QuizConfig ? JSON.parse(exercise.QuizConfig) : {};
        const passScore = typeof config.passScore === 'number' && Number.isFinite(config.passScore)
          ? config.passScore
          : null;
        if (passScore !== null) passed = percentage >= passScore;
      } else if (attempt.Submissions.length) {
        passed = attempt.Submissions.some((submission) => submission.IsCorrect);
      }

      return {
        attemptId: attempt.AttemptID,
        exerciseId: exercise.ExerciseID,
        title: exercise.Title,
        type: isQuiz ? 'Quiz' : 'Practice',
        courseName: exercise.Lessons?.Chapters?.Courses?.Title || '',
        chapterName: exercise.Lessons?.Chapters?.Title || '',
        lessonName: exercise.Lessons?.Title || '',
        startTime: attempt.StartTime,
        endTime: attempt.EndTime,
        score,
        maxScore,
        percentage,
        passed,
        gradingStatus,
        instructorFeedback: attempt.InstructorFeedback || ''
      };
    });
    const visibleResults = results.filter((result) => result.percentage !== null);
    const scoredResults = visibleResults.filter((result) => result.passed !== null);
    const passedCount = scoredResults.filter((result) => result.passed).length;

    res.status(200).json({
      success: true,
      data: {
        summary: {
          attemptCount: results.length,
          averagePercentage: visibleResults.length
            ? Number((visibleResults.reduce((sum, result) => sum + result.percentage, 0) / visibleResults.length).toFixed(1))
            : 0,
          passedCount,
          passRate: scoredResults.length
            ? Number(((passedCount / scoredResults.length) * 100).toFixed(1))
            : 0
        },
        results
      }
    });
  } catch (error) {
    console.error('Lỗi lấy kết quả học tập:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

const getStudentQuizResultDetail = async (req, res) => {
  try {
    const studentId = req.user.userId;
    const attemptId = Number.parseInt(req.params.attemptId, 10);

    if (!Number.isInteger(attemptId) || attemptId <= 0) {
      return res.status(400).json({ success: false, message: 'Lượt làm bài không hợp lệ' });
    }

    const attempt = await prisma.testAttempts.findFirst({
      where: { AttemptID: attemptId, UserID: studentId },
      include: {
        Exercises: {
          select: { Title: true, Type: true, MaxScore: true }
        },
        Submissions: {
          orderBy: { SubmissionID: 'asc' },
          include: {
            Answers: {
              select: { AnswerID: true, Content: true }
            },
            TestQuestions: {
              select: {
                Content: true,
                QuestionType: true,
                Points: true,
                Explanation: true,
                Answers: {
                  select: { AnswerID: true, Content: true, IsCorrect: true },
                  orderBy: { AnswerID: 'asc' }
                }
              }
            }
          }
        }
      }
    });

    if (!attempt) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy kết quả bài kiểm tra' });
    }
    if (
      attempt.Exercises.Type === 'Quiz' &&
      ['Pending', 'Draft'].includes(attempt.GradingStatus) &&
      attempt.Submissions.some((submission) => submission.TestQuestions.QuestionType === 'essay')
    ) {
      return res.status(409).json({ success: false, message: 'Kết quả đang chờ giảng viên chấm và công bố' });
    }

    if (attempt.Exercises.Type !== 'Quiz') {
      return res.status(200).json({
        success: true,
        data: {
          attemptId: attempt.AttemptID,
          type: 'Practice',
          title: attempt.Exercises.Title,
          totalScore: Number(attempt.TotalScore),
          maxScore: Number(attempt.Exercises.MaxScore) || 10,
          instructorFeedback: attempt.InstructorFeedback || '',
          submissions: attempt.Submissions.map((submission) => {
            let code = submission.CodeSubmitted;
            let savedTestCases = [];
            let questionResults = [];

            if (typeof code === 'string') {
              try {
                const parsed = JSON.parse(code);
                if (parsed && typeof parsed === 'object' && typeof parsed.answer === 'string') {
                  code = parsed.answer;
                  savedTestCases = Array.isArray(parsed.testCases) ? parsed.testCases : [];
                  questionResults = Array.isArray(parsed.questions) ? parsed.questions : [];
                }
              } catch (error) {
                if (!(error instanceof SyntaxError)) throw error;
              }
            }

            return {
              question: submission.TestQuestions.Content,
              codeSubmitted: code,
              isCorrect: submission.IsCorrect,
              scoreEarned: Number(submission.ScoreEarned),
              points: Number(submission.TestQuestions.Points),
              questionResults,
              testCases: savedTestCases.map((testCase) => {
                const hidden = testCase?.hidden === true;
                return {
                  input: hidden || typeof testCase?.input !== 'string' ? '' : testCase.input,
                  expected: hidden || typeof testCase?.expected !== 'string' ? '' : testCase.expected,
                  status: typeof testCase?.status === 'string' ? testCase.status : '',
                  actual: hidden || typeof testCase?.actual !== 'string' ? '' : testCase.actual,
                  passed: testCase?.passed === true,
                  hidden
                };
              })
            };
          })
        }
      });
    }

    const questions = attempt.Submissions.map((submission) => {
      let savedAnswer = submission.CodeSubmitted;
      let snapshot = null;

      if (typeof savedAnswer === 'string') {
        try {
          const parsed = JSON.parse(savedAnswer);
          if (parsed && typeof parsed === 'object') {
            snapshot = parsed;
            savedAnswer = parsed.answer ?? null;
          }
        } catch (error) {
          if (!(error instanceof SyntaxError)) throw error;
        }
      }

      return {
        question: snapshot?.question || submission.TestQuestions.Content,
        type: snapshot?.type || submission.TestQuestions.QuestionType,
        points: Number(submission.TestQuestions.Points),
        scoreEarned: Number(submission.ScoreEarned),
        isCorrect: submission.IsCorrect,
        selectedAnswer: savedAnswer ?? submission.Answers?.Content ?? null,
        codeSubmitted: snapshot?.type === 'code' && typeof snapshot?.answer === 'string' ? snapshot.answer : null,
        testCases: snapshot?.type === 'code' && Array.isArray(snapshot?.testCases)
          ? snapshot.testCases.map((testCase) => {
              const hidden = testCase?.hidden === true;
              return {
                input: hidden || typeof testCase?.input !== 'string' ? '' : testCase.input,
                expectedOutput: hidden || typeof testCase?.expected !== 'string' ? '' : testCase.expected,
                actualOutput: hidden || typeof testCase?.actual !== 'string' ? '' : testCase.actual,
                status: typeof testCase?.status === 'string' ? testCase.status : '',
                passed: testCase?.passed === true,
                hidden
              };
            })
          : [],
        correctAnswers: submission.TestQuestions.Answers
          .filter((answer) => answer.IsCorrect)
          .map((answer) => answer.Content),
        options: submission.TestQuestions.Answers.map((answer) => ({
          content: answer.Content,
          isCorrect: answer.IsCorrect,
          isSelected: answer.AnswerID === submission.Answers?.AnswerID ||
            (!submission.Answers && typeof savedAnswer === 'string' && answer.Content === savedAnswer)
        })),
        explanation: submission.TestQuestions.Explanation
      };
    });

    res.status(200).json({
      success: true,
      data: {
        attemptId: attempt.AttemptID,
        type: 'Quiz',
        title: attempt.Exercises.Title,
        totalScore: Number(attempt.TotalScore),
        instructorFeedback: attempt.InstructorFeedback || '',
        questions
      }
    });
  } catch (error) {
    console.error('Lỗi lấy chi tiết kết quả bài kiểm tra:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

const getStudentNotifications = async (req, res) => {
  try {
    const notifications = await prisma.notifications.findMany({
      where: { UserID: req.user.userId },
      orderBy: { CreatedAt: 'desc' },
      select: {
        NotificationID: true,
        Title: true,
        Message: true,
        IsRead: true,
        CreatedAt: true,
        NotificationType: true,
        ActionLabel: true,
        ActionUrl: true
      }
    });
    res.status(200).json({ success: true, data: notifications });
  } catch (error) {
    console.error('Lỗi lấy thông báo học viên:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

const markAllStudentNotificationsRead = async (req, res) => {
  try {
    const updated = await prisma.notifications.updateMany({
      where: { UserID: req.user.userId, IsRead: false },
      data: { IsRead: true }
    });
    res.status(200).json({
      success: true,
      message: 'Đã đánh dấu tất cả thông báo đã đọc',
      data: { updatedCount: updated.count }
    });
  } catch (error) {
    console.error('Lỗi đánh dấu tất cả thông báo đã đọc:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

const markStudentNotificationRead = async (req, res) => {
  try {
    const notificationId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(notificationId) || notificationId <= 0) {
      return res.status(400).json({ success: false, message: 'Thông báo không hợp lệ' });
    }

    const updated = await prisma.notifications.updateMany({
      where: { NotificationID: notificationId, UserID: req.user.userId },
      data: { IsRead: true }
    });
    if (!updated.count) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy thông báo' });
    }
    res.status(200).json({ success: true, message: 'Đã đánh dấu đã đọc' });
  } catch (error) {
    console.error('Lỗi cập nhật trạng thái thông báo:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

const path = require('path');
const { spawn } = require('child_process');

const EXERCISE_DRAFT_DIR = path.join(__dirname, '../../data/exercise-drafts');
const MAX_EXERCISE_DRAFT_LENGTH = 100000;
const EXERCISE_DRAFT_TTL_MS = Math.max(1, Number.parseInt(process.env.EXERCISE_DRAFT_TTL_DAYS || '30', 10)) * 24 * 60 * 60 * 1000;
let lastExerciseDraftCleanupAt = 0;

const getExerciseDraftPath = (userId, exerciseId) => path.join(EXERCISE_DRAFT_DIR, `${userId}_${exerciseId}.json`);

const removeExerciseCodeDraft = async (userId, exerciseId) => {
  const draftPath = getExerciseDraftPath(userId, exerciseId);
  try {
    await fs.promises.unlink(draftPath);
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
};

const cleanupExerciseCodeDrafts = async ({ maxAgeMs = EXERCISE_DRAFT_TTL_MS, force = false } = {}) => {
  const now = Date.now();
  if (!force && lastExerciseDraftCleanupAt && now - lastExerciseDraftCleanupAt < 6 * 60 * 60 * 1000) {
    return { scanned: 0, deleted: 0, skipped: true };
  }
  lastExerciseDraftCleanupAt = now;

  let entries = [];
  try {
    entries = await fs.promises.readdir(EXERCISE_DRAFT_DIR, { withFileTypes: true });
  } catch (error) {
    if (error?.code === 'ENOENT') return { scanned: 0, deleted: 0, skipped: false };
    throw error;
  }

  let deleted = 0;
  for (const entry of entries) {
    if (!entry.isFile() || !/^\d+_\d+\.json$/.test(entry.name)) continue;
    const fullPath = path.join(EXERCISE_DRAFT_DIR, entry.name);
    try {
      const stat = await fs.promises.stat(fullPath);
      const age = now - stat.mtimeMs;
      if (age <= maxAgeMs) continue;
      await fs.promises.unlink(fullPath);
      deleted += 1;
    } catch (error) {
      if (error?.code !== 'ENOENT') {
        console.error('Lỗi dọn nháp bài tập:', fullPath, error);
      }
    }
  }
  return { scanned: entries.length, deleted, skipped: false };
};

const saveExerciseCodeDraft = async (req, res) => {
  const exerciseId = Number.parseInt(req.params.id, 10);
  const code = req.body?.code;

  if (!Number.isInteger(exerciseId) || exerciseId <= 0) {
    return res.status(400).json({ success: false, message: 'ID bài tập không hợp lệ.' });
  }
  if (typeof code !== 'string' || code.length > MAX_EXERCISE_DRAFT_LENGTH) {
    return res.status(400).json({ success: false, message: 'Nội dung bài làm nháp không hợp lệ.' });
  }

  try {
    if (code === '') {
      await removeExerciseCodeDraft(req.user.userId, exerciseId);
      return res.json({ success: true, message: 'Đã xóa bài làm nháp' });
    }

    await fs.promises.mkdir(EXERCISE_DRAFT_DIR, { recursive: true });
    await fs.promises.writeFile(
      getExerciseDraftPath(req.user.userId, exerciseId),
      JSON.stringify({ code, updatedAt: new Date().toISOString() }),
      'utf8'
    );
    return res.json({ success: true, message: 'Đã lưu bài làm nháp' });
  } catch (error) {
    console.error('Lỗi lưu bài làm nháp:', error);
    return res.status(500).json({ success: false, message: 'Không thể lưu bài làm nháp.' });
  }
};

const getExerciseCodeDraft = async (req, res) => {
  const exerciseId = Number.parseInt(req.params.id, 10);

  if (!Number.isInteger(exerciseId) || exerciseId <= 0) {
    return res.status(400).json({ success: false, message: 'ID bài tập không hợp lệ.' });
  }

  try {
    const raw = await fs.promises.readFile(getExerciseDraftPath(req.user.userId, exerciseId), 'utf8');
    const parsed = JSON.parse(raw);
    return res.json({
      success: true,
      data: {
        code: typeof parsed?.code === 'string' ? parsed.code : '',
        updatedAt: typeof parsed?.updatedAt === 'string' ? parsed.updatedAt : null
      }
    });
  } catch (error) {
    if (error?.code === 'ENOENT' || error instanceof SyntaxError) {
      return res.json({ success: true, data: { code: '', updatedAt: null } });
    }
    console.error('Lỗi đọc bài làm nháp:', error);
    return res.status(500).json({ success: false, message: 'Không thể đọc bài làm nháp.' });
  }
};

// API Thực thi mã Python
const MAX_PYTHON_CODE_LENGTH = 100000;
const MAX_PYTHON_TEST_CASES = 50;
const MAX_PYTHON_IO_LENGTH = 10000;
const MAX_PYTHON_OUTPUT_LENGTH = 10000;

const validatePythonExecutionPayload = (code, testCases) => {
  if (typeof code !== 'string' || !code.trim()) {
    return { ok: false, message: 'Vui lòng nhập mã nguồn' };
  }
  if (code.length > MAX_PYTHON_CODE_LENGTH) {
    return { ok: false, message: `Mã nguồn vượt quá ${MAX_PYTHON_CODE_LENGTH.toLocaleString('vi-VN')} ký tự.` };
  }
  if (!Array.isArray(testCases)) {
    return { ok: false, message: 'Danh sách testcase không hợp lệ.' };
  }
  if (testCases.length > MAX_PYTHON_TEST_CASES) {
    return { ok: false, message: `Chỉ được chạy tối đa ${MAX_PYTHON_TEST_CASES} testcase mỗi lần.` };
  }

  for (let index = 0; index < testCases.length; index += 1) {
    const tc = testCases[index] && typeof testCases[index] === 'object' ? testCases[index] : {};
    const input = typeof tc.input === 'string' ? tc.input : String(tc.input ?? '');
    const expected = typeof tc.expected === 'string'
      ? tc.expected
      : typeof tc.expectedOutput === 'string'
        ? tc.expectedOutput
        : String(tc.expected ?? tc.expectedOutput ?? '');
    if (input.length > MAX_PYTHON_IO_LENGTH || expected.length > MAX_PYTHON_IO_LENGTH) {
      return { ok: false, message: `Input/expected của testcase ${index + 1} vượt quá ${MAX_PYTHON_IO_LENGTH.toLocaleString('vi-VN')} ký tự.` };
    }
  }

  return { ok: true };
};

const normalizePythonTestCase = (testCase) => {
  const tc = testCase && typeof testCase === 'object' ? testCase : {};
  return {
    ...tc,
    input: typeof tc.input === 'string' ? tc.input : String(tc.input ?? ''),
    expected: typeof tc.expected === 'string'
      ? tc.expected
      : typeof tc.expectedOutput === 'string'
        ? tc.expectedOutput
        : String(tc.expected ?? tc.expectedOutput ?? '')
  };
};

const runPythonTests = async (code, testCases) => {
  const normalizedTestCases = (Array.isArray(testCases) ? testCases : []).map(normalizePythonTestCase);
  const validation = validatePythonExecutionPayload(code, normalizedTestCases);
  if (!validation.ok) {
    throw Object.assign(new Error(validation.message), { statusCode: 400 });
  }

  const baseTempDir = path.join(__dirname, '../../../temp');
  await fs.promises.mkdir(baseTempDir, { recursive: true });
  const tempDir = await fs.promises.mkdtemp(path.join(baseTempDir, 'python-run-'));
  const filePath = path.join(tempDir, 'script.py');

  try {
    await fs.promises.writeFile(filePath, code, 'utf8');
    const results = [];

    for (const tc of normalizedTestCases) {
      const result = await new Promise((resolve) => {
        let settled = false;
        let output = '';
        let error = '';
        let outputLimitExceeded = false;
        let pythonProcess = null;

        const finish = (payload) => {
          if (settled) return;
          settled = true;
          clearTimeout(timeout);
          resolve(payload);
        };

        const killProcessTree = () => {
          if (!pythonProcess || pythonProcess.killed) return;
          try {
            if (process.platform === 'win32' && pythonProcess.pid) {
              spawn('taskkill', ['/pid', String(pythonProcess.pid), '/T', '/F'], {
                windowsHide: true,
                stdio: 'ignore'
              });
              return;
            }
            pythonProcess.kill('SIGKILL');
          } catch {
            try { pythonProcess.kill(); } catch {}
          }
        };

        const appendOutput = (chunk, target) => {
          if (settled || outputLimitExceeded) return;
          const text = chunk.toString();
          const nextLength = output.length + error.length + text.length;
          if (nextLength > MAX_PYTHON_OUTPUT_LENGTH) {
            outputLimitExceeded = true;
            killProcessTree();
            finish({ status: 'Error', actual: `Output vượt quá ${MAX_PYTHON_OUTPUT_LENGTH.toLocaleString('vi-VN')} ký tự.`, passed: false });
            return;
          }
          if (target === 'stdout') output += text;
          else error += text;
        };

        try {
          pythonProcess = spawn('python', [filePath], {
            cwd: tempDir,
            windowsHide: true,
            env: {
              PATH: process.env.PATH || '',
              SYSTEMROOT: process.env.SYSTEMROOT || '',
              WINDIR: process.env.WINDIR || '',
              PYTHONIOENCODING: 'utf-8',
              PYTHONUTF8: '1'
            },
            stdio: ['pipe', 'pipe', 'pipe']
          });
        } catch {
          finish({ status: 'Error', actual: 'Không thể khởi chạy trình thực thi Python.', passed: false });
          return;
        }

        const timeout = setTimeout(() => {
          killProcessTree();
          finish({ status: 'Error', actual: 'Timeout: Chạy quá 3 giây', passed: false });
        }, 3000);

        pythonProcess.on('error', () => {
          killProcessTree();
          finish({ status: 'Error', actual: 'Không thể khởi chạy trình thực thi Python.', passed: false });
        });

        if (tc.input) {
          try {
            pythonProcess.stdin.write(tc.input + '\n');
          } catch {}
        }
        try { pythonProcess.stdin.end(); } catch {}

        pythonProcess.stdout.on('data', (data) => appendOutput(data, 'stdout'));
        pythonProcess.stderr.on('data', (data) => appendOutput(data, 'stderr'));

        pythonProcess.on('close', (code, signal) => {
          if (settled) return;
          if (outputLimitExceeded) {
            finish({ status: 'Error', actual: `Output vượt quá ${MAX_PYTHON_OUTPUT_LENGTH.toLocaleString('vi-VN')} ký tự.`, passed: false });
            return;
          }
          if (error) {
            finish({ status: 'Error', actual: 'Lỗi khi thực thi mã Python.', passed: false });
            return;
          }
          if (code !== 0 || signal) {
            finish({ status: 'Error', actual: 'Lỗi khi thực thi mã Python.', passed: false });
            return;
          }
          const actualOutput = output.trim();
          const expectedOutput = tc.expected ? tc.expected.trim() : '';
          const passed = actualOutput === expectedOutput;
          finish({ status: passed ? 'Pass' : 'Fail', actual: actualOutput, passed });
        });
      });

      results.push({ ...tc, ...result });
    }

    return results;
  } finally {
    await fs.promises.rm(tempDir, { recursive: true, force: true });
  }
};

const executeCode = async (req, res) => {
  const { code, testCases } = req.body || {};
  const normalizedTestCases = Array.isArray(testCases) ? testCases : [];
  const validation = validatePythonExecutionPayload(code, normalizedTestCases);

  if (!validation.ok) {
    return res.status(400).json({ success: false, message: validation.message });
  }

  try {
    const results = await runPythonTests(code, normalizedTestCases);
    const mappedResults = results.map((item) => ({
      ...item,
      expectedOutput: typeof item?.expected === 'string' ? item.expected : '',
      actualOutput: typeof item?.actual === 'string' ? item.actual : ''
    }));
    return res.status(200).json({ success: true, results: mappedResults });
  } catch (err) {
    if (err?.statusCode === 400) {
      return res.status(400).json({ success: false, message: err.message || 'Dữ liệu thực thi không hợp lệ.' });
    }
    console.error('Lỗi quá trình chạy code:', err);
    return res.status(500).json({ success: false, message: 'Lỗi máy chủ khi chạy code' });
  }
};

// Lưu kết quả nộp bài tập chuẩn theo Database PythonElearning
const submitExercise = async (req, res) => {
  try {
    // 1. LẤY ID NGƯỜI DÙNG TỪ TOKEN
    const studentId = req.user?.userId;

    if (!studentId) {
      return res.status(401).json({ success: false, message: 'Lỗi xác thực: Không tìm thấy ID học viên.' });
    }

    const { exerciseId, courseId, code, answers } = req.body;

    if (
      !Number.isSafeInteger(Number(exerciseId)) ||
      Number(exerciseId) <= 0 ||
      !Number.isSafeInteger(Number(courseId)) ||
      Number(courseId) <= 0
    ) {
      return res.status(400).json({ success: false, message: 'Thiếu dữ liệu nộp bài.' });
    }

    const exIdInt = parseInt(exerciseId);
    const cIdInt = parseInt(courseId);

    // 2. LẤY THÔNG TIN BÀI TẬP VÀ XỬ LÝ KHÓA NGOẠI (TOPIC_ID)
    const exercise = await prisma.exercises.findUnique({
      where: { ExerciseID: exIdInt },
      select: {
        MaxScore: true,
        TopicID: true,
        TestCases: true,
        QuizConfig: true,
        KnowledgeTopics: {
          select: {
            CourseID: true,
            Courses: { select: { Status: true } }
          }
        },
        Lessons: {
          select: {
            Status: true,
            Title: true,
            Chapters: {
              select: {
                Title: true,
                CourseID: true,
                Courses: { select: { Status: true } }
              }
            }
          }
        }
      }
    });

    if (!exercise) return res.status(404).json({ success: false, message: 'Bài tập không tồn tại.' });
    if (exercise.Lessons && exercise.Lessons.Status !== 'Published') {
      return res.status(404).json({ success: false, message: 'Bài học này chưa được giảng viên xuất bản.' });
    }
    const exerciseCourseId = exercise.Lessons?.Chapters?.CourseID || exercise.KnowledgeTopics?.CourseID;
    const courseStatus = exercise.Lessons?.Chapters?.Courses?.Status || exercise.KnowledgeTopics?.Courses?.Status;
    if (exerciseCourseId && courseStatus !== 'Published') {
      return res.status(409).json({ success: false, message: 'Khóa học này hiện không khả dụng, không thể nộp bài.' });
    }
    if (
      exerciseCourseId !== cIdInt ||
      (exercise.TopicID && exercise.KnowledgeTopics?.CourseID !== cIdInt)
    ) {
      return res.status(400).json({ success: false, message: 'Khóa học không khớp với bài tập.' });
    }

    const activeEnrollment = await prisma.enrollments.findFirst({
      where: { UserID: studentId, CourseID: cIdInt, Status: 'Active' },
      select: { EnrollmentID: true }
    });
    if (!activeEnrollment) {
      return res.status(403).json({ success: false, message: 'Bạn cần có ghi danh đang hoạt động trong khóa học để nộp bài.' });
    }
    
    let practiceConfig = {};
    if (exercise.QuizConfig) {
      try {
        practiceConfig = JSON.parse(exercise.QuizConfig) || {};
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
      }
    }
    const subtype = ['code', 'multipleChoice', 'theory'].includes(practiceConfig.subtype)
      ? practiceConfig.subtype
      : 'code';

    if (subtype === 'theory') {
      return res.status(400).json({ success: false, message: 'Bài lý thuyết chỉ để đọc, không cần nộp bài.' });
    }

    let submittedCode = typeof code === 'string' ? code : '';
    let expectedTestCases = [];
    let serverTestResults = [];
    let testCases = [];
    let mcqResults = [];
    let verifiedPassed = false;
    let scoreEarned = 0;

    if (subtype === 'multipleChoice') {
      const practiceQuestions = Array.isArray(practiceConfig.questions) ? practiceConfig.questions : [];
      if (!Array.isArray(answers) || !practiceQuestions.length) {
        return res.status(400).json({ success: false, message: 'Thiếu dữ liệu nộp bài.' });
      }
      const answersByQuestion = new Map(
        answers.map((answer) => [String(answer?.questionId), answer?.value])
      );
      if (answersByQuestion.size !== practiceQuestions.length ||
          practiceQuestions.some((question) => !answersByQuestion.has(String(question?.id)))) {
        return res.status(400).json({ success: false, message: 'Vui lòng trả lời đầy đủ câu hỏi.' });
      }

      let totalPoints = 0;
      let earnedPoints = 0;
      for (const question of practiceQuestions) {
        const correctOption = Array.isArray(question?.options)
          ? question.options.find((option) => option?.isCorrect === true)
          : null;
        const selected = answersByQuestion.get(String(question?.id));
        const isCorrect = Boolean(correctOption) && String(selected) === String(correctOption.id);
        const points = Number(question?.points) > 0 ? Number(question.points) : 1;
        totalPoints += points;
        if (isCorrect) earnedPoints += points;
        mcqResults.push({
          questionId: String(question?.id ?? ''),
          question: typeof question?.text === 'string' ? question.text : '',
          selectedAnswerId: selected === undefined || selected === null ? null : String(selected),
          correctAnswerId: correctOption ? String(correctOption.id) : null,
          points,
          earnedPoints: isCorrect ? points : 0,
          passed: isCorrect
        });
      }
      verifiedPassed = totalPoints > 0 && earnedPoints === totalPoints;
      scoreEarned = totalPoints > 0
        ? Number((((exercise?.MaxScore || 10) * earnedPoints) / totalPoints).toFixed(2))
        : 0;
    } else {
      if (typeof code !== 'string' || !code.trim()) {
        return res.status(400).json({ success: false, message: 'Vui lòng nhập mã nguồn.' });
      }
      if (exercise.TestCases) {
        try {
          const parsedTestCases = JSON.parse(exercise.TestCases);
          if (Array.isArray(parsedTestCases)) expectedTestCases = parsedTestCases;
        } catch (error) {
          if (!(error instanceof SyntaxError)) throw error;
        }
      }

      serverTestResults = await runPythonTests(submittedCode, expectedTestCases);
      verifiedPassed = serverTestResults.length > 0 && serverTestResults.every((item) => item.passed);
      testCases = serverTestResults.map((testCase, index) => ({
        input: typeof testCase?.input === 'string' ? testCase.input : '',
        expected: typeof testCase?.expected === 'string' ? testCase.expected : '',
        expectedOutput: typeof testCase?.expected === 'string' ? testCase.expected : '',
        actual: typeof testCase?.actual === 'string' ? testCase.actual : '',
        actualOutput: typeof testCase?.actual === 'string' ? testCase.actual : '',
        status: ['Pass', 'Fail', 'Error'].includes(testCase?.status) ? testCase.status : testCase.passed ? 'Pass' : 'Fail',
        passed: testCase.passed === true,
        hidden: expectedTestCases[index]?.hidden === true
      }));
      scoreEarned = verifiedPassed ? (exercise?.MaxScore || 10) : 0;
    }

    // 3. XỬ LÝ LỖI KHÓA NGOẠI TẬN GỐC (TỰ TẠO TOPIC NẾU THIẾU)
    let validTopicId = exercise?.TopicID;
    
    if (!validTopicId) {
      // Tìm thử xem có Topic nào trong DB không
      let fallbackTopic = await prisma.knowledgeTopics.findFirst({
         where: { CourseID: cIdInt } // Ưu tiên tìm Topic của khóa học hiện tại
      });

      // NẾU KHÔNG CÓ TOPIC NÀO TRONG DATABASE -> TỰ TẠO 1 TOPIC MỚI
      if (!fallbackTopic) {
         fallbackTopic = await prisma.knowledgeTopics.create({
            data: {
               CourseID: cIdInt,
               TopicName: (exercise?.Lessons?.Chapters?.Title || "General Programming (Auto-generated)").slice(0, 150),
               Description: exercise?.Lessons?.Title || "Chủ đề tự động tạo cho các bài tập thực hành Code."
            }
         });
      }
      validTopicId = fallbackTopic.TopicID;
    }

    // 4. TRANSACTION GHI DỮ LIỆU
    const result = await prisma.$transaction(async (prisma) => {
      const submittedAt = new Date();
      
      // BƯỚC 1: Tạo TestAttempt
      const attempt = await prisma.testAttempts.create({
        data: {
          UserID: studentId,
          ExerciseID: exIdInt,
          StartTime: submittedAt,
          EndTime: submittedAt,
          TotalScore: scoreEarned
        }
      });

      // BƯỚC 2: Tìm hoặc tạo Question giả
      let firstQuestion = await prisma.testQuestions.findFirst({
        where: { ExerciseID: exIdInt }
      });

      if (!firstQuestion) {
        firstQuestion = await prisma.testQuestions.create({
          data: {
            ExerciseID: exIdInt,
            TopicID: validTopicId, // Đảm bảo 100% có TopicID hợp lệ
            Content: "Coding Challenge",
            Points: exercise?.MaxScore || 10
          }
        });
      }

      // BƯỚC 3: Lưu mã code vào Submissions
      await prisma.submissions.create({
        data: {
          AttemptID: attempt.AttemptID,
          QuestionID: firstQuestion.QuestionID,
          CodeSubmitted: JSON.stringify({ answer: submittedCode, code: submittedCode, testCases, subtype, questions: mcqResults }),
          IsCorrect: verifiedPassed,
          ScoreEarned: scoreEarned
        }
      });

      // BƯỚC 4: Ghi nhận hoạt động vào LearningActivities
      await prisma.learningActivities.create({
        data: {
          UserID: studentId,
          CourseID: cIdInt,
          ExerciseID: exIdInt,
          ActionType: 'Submit Code',
          TimeSpentSeconds: 0,
          Score: scoreEarned,
          IsCompleted: verifiedPassed,
          CreatedAt: submittedAt
        }
      });

      await updateTopicProgress(prisma, {
        userId: studentId,
        topicId: validTopicId,
        attempted: 1,
        correct: verifiedPassed ? 1 : 0,
        averageScore: verifiedPassed ? 100 : 0,
        attemptedAt: submittedAt
      });

      if (verifiedPassed) {
        await prisma.learningPathItems.updateMany({
          where: {
            TargetExerciseID: exIdInt,
            LearningPaths: {
              is: { UserID: studentId, CourseID: cIdInt, Status: 'Active' }
            }
          },
          data: { IsCompleted: true }
        });
      }

      return attempt;
    });

    await removeExerciseCodeDraft(studentId, exIdInt).catch((draftError) => {
      console.error('Không thể xóa bài làm nháp sau khi nộp bài:', draftError);
    });
    void cleanupExerciseCodeDrafts().catch((cleanupError) => {
      console.error('Không thể dọn nháp bài tập cũ:', cleanupError);
    });

    const courseCompletion = await syncCourseCompletion(prisma, studentId, cIdInt);
    res.status(200).json({
      success: true,
      message: 'Đã lưu kết quả thành công',
      data: {
        ...result,
        score: scoreEarned,
        maxScore: exercise?.MaxScore || 10,
        passed: verifiedPassed,
        testResults: testCases,
        questionResults: mcqResults,
        feedback: subtype === 'multipleChoice'
          ? verifiedPassed
            ? 'Bài làm đã trả lời đúng toàn bộ câu hỏi.'
            : 'Bài làm chưa trả lời đúng toàn bộ câu hỏi.'
          : verifiedPassed
            ? 'Bài làm đã vượt qua toàn bộ test case hiển thị.'
            : 'Bài làm chưa vượt qua toàn bộ test case.',
        courseCompletion
      }
    });
  } catch (error) {
    console.error('Lỗi lưu nộp bài:', error);
    res.status(500).json({ success: false, message: 'Lỗi server khi lưu bài' });
  }
};

module.exports = { 
  getDashboardData, 
  getCourseData, 
  getProfileData, 
  getAllExercises,
  getLessonDetail,
  getStudentLessonSlide,
  getExploreData,
  getExploreCourseDetail,
  getExploreEnrollmentStatus,
  recordLessonTime,
  completeLesson,
  enrollCourse,
  getExerciseDetail,
  saveExerciseCodeDraft,
  cleanupExerciseCodeDrafts,
  getExerciseCodeDraft,
  executeCode,
  submitExercise,
  getStudentQuizzes,
  getStudentQuiz,
  submitStudentQuiz,
  getStudentResults,
  getStudentQuizResultDetail,
  getStudentNotifications,
  markAllStudentNotificationsRead,
  markStudentNotificationRead
};