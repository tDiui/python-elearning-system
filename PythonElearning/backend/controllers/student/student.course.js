const fs = require('fs');
const { prisma, Prisma } = require('./student.shared');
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

    const toPercentScore = (raw) => {
      const value = Number(raw) || 0;
      return Math.min(Math.max(value <= 10 ? value * 10 : value, 0), 100);
    };
    const overallMastery = average(topicProgress.map((item) => Number(item.MasteryLevel) || 0));
    const recordedScores = activities
      .filter((activity) => activity.Score !== null)
      .map((activity) => toPercentScore(activity.Score));
    const statsAverageScores = learningStats
      .map((item) => Number(item.AverageScore) || 0)
      .filter((value) => value > 0)
      .map((value) => toPercentScore(value));
    const statsAverageScore = average(statsAverageScores);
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
    const safeSearch = search.replace(/[\[%_]/g, '[$&]');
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
      ...(safeSearch ? {
        OR: [
          { Title: { contains: safeSearch } },
          { Description: { contains: safeSearch } },
          { Users: { FullName: { contains: safeSearch } } },
          { Categories: { CategoryName: { contains: safeSearch } } },
          { KnowledgeTopics: { some: { TopicName: { contains: safeSearch } } } }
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

module.exports = {
  getCourseData,
  getProfileData,
  getLessonDetail,
  getStudentLessonSlide,
  getExploreData,
  getExploreCourseDetail,
  getExploreEnrollmentStatus,
  recordLessonTime,
  completeLesson,
  enrollCourse
};
