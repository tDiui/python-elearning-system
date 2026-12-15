const fs = require('fs');
const { prisma, Prisma } = require('./teacher.shared');
const {
  createLessonSlide,
  getLessonSlidePath,
  getSlideExtension,
  hasValidSlideSignature,
  MAX_SLIDE_SIZE,
  removeLessonSlide
} = require('../../utils/lessonSlides');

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

const getSlideRouteUrl = (lessonId, asset, format) =>
  `/api/teacher/lesson/${lessonId}/slides/${format}?asset=${encodeURIComponent(asset)}`;

const calculateScorePercentage = (score, maxScore) => {
  const scoreValue = Number(score);
  const maxScoreValue = Number(maxScore);
  if (!Number.isFinite(scoreValue)) return 0;
  const scoreScale = scoreValue > 10 ? 100 : maxScoreValue || 10;
  return Math.min(100, Math.max(0, scoreValue / scoreScale * 100));
};

const normalizeCategoryName = (value = '') => String(value)
  .trim()
  .toLowerCase()
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '');

const parseCategoryId = (value) => {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
};

const handleCategoryError = (res, error, defaultMessage) => {
  if (error.code === 'P2002') {
    return res.status(409).json({ success: false, message: 'Tên danh mục đã tồn tại.' });
  }
  if (error.code === 'P2003') {
    return res.status(409).json({ success: false, message: 'Danh mục đang được khóa học sử dụng.' });
  }
  console.error(defaultMessage, error);
  return res.status(500).json({ success: false, message: defaultMessage });
};
const getTeacherCourseManagement = async (req, res) => {
  try {
    const teacherId = req.user.userId;
    const requestedCourseId = req.query.courseId === undefined ? null : Number(req.query.courseId);
    if (
      req.query.courseId !== undefined &&
      (!Number.isSafeInteger(requestedCourseId) || requestedCourseId <= 0)
    ) {
      return res.status(400).json({ success: false, message: 'ID khóa học không hợp lệ.' });
    }

    const availableCourses = await prisma.courses.findMany({
      where: { InstructorID: teacherId },
      orderBy: { Title: 'asc' },
      select: { CourseID: true, Title: true }
    });
    const selectedCourse = requestedCourseId
      ? availableCourses.find((item) => item.CourseID === requestedCourseId)
      : availableCourses[0];
    if (requestedCourseId && !selectedCourse) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy khóa học thuộc quyền quản lý của bạn.' });
    }
    const courseOptions = availableCourses.map((item) => ({ id: item.CourseID, title: item.Title }));
    if (!selectedCourse) return res.status(200).json({ success: true, data: null, courses: courseOptions });

    const [course, categories] = await Promise.all([
      prisma.courses.findFirst({
        where: { CourseID: selectedCourse.CourseID, InstructorID: teacherId },
        include: {
          Categories: { select: { CategoryID: true, CategoryName: true } },
          Chapters: {
            orderBy: { OrderIndex: 'asc' },
            include: {
              Lessons: {
                orderBy: { OrderIndex: 'asc' },
                include: { Exercises: true } // Lấy kèm bài tập liên kết
              }
            }
          }
        }
      }),
      prisma.categories.findMany({
        orderBy: { CategoryName: 'asc' },
        select: { CategoryID: true, CategoryName: true }
      })
    ]);

    if (!course) return res.status(200).json({ success: true, data: null, courses: courseOptions });

    const [exerciseCount, quizCount] = await Promise.all([
      prisma.exercises.count({
        where: { Type: 'Practice', Lessons: { Chapters: { CourseID: course.CourseID } } }
      }),
      prisma.exercises.count({
        where: { Type: 'Quiz', Lessons: { Chapters: { CourseID: course.CourseID } } }
      })
    ]);

    const lessonIds = course.Chapters.flatMap(chapter =>
      chapter.Lessons.filter((lesson) => lesson.Status === 'Published').map((lesson) => lesson.LessonID)
    );
    const completionActivities = lessonIds.length
      ? await prisma.learningActivities.findMany({
          where: {
            CourseID: course.CourseID,
            LessonID: { in: lessonIds },
            ActionType: 'LessonCompleted',
            IsCompleted: true
          },
          select: {
            LessonID: true,
            UserID: true,
            Users: { select: { FullName: true, Email: true } }
          },
          orderBy: { CreatedAt: 'asc' }
        })
      : [];
    const completedStudentsByLesson = new Map();
    for (const activity of completionActivities) {
      if (!activity.LessonID) continue;
      if (!completedStudentsByLesson.has(activity.LessonID)) {
        completedStudentsByLesson.set(activity.LessonID, new Map());
      }
      completedStudentsByLesson.get(activity.LessonID).set(activity.UserID, {
        id: activity.UserID,
        name: activity.Users.FullName || activity.Users.Email
      });
    }

    const formattedData = {
      id: course.CourseID,
      title: course.Title,
      description: course.Description || '',
      categoryId: course.CategoryID,
      categoryName: course.Categories.CategoryName,
      status: course.Status,
      categories: categories.map((category) => ({
        id: category.CategoryID,
        name: category.CategoryName
      })),
      stats: {
        lessons: course.Chapters.reduce((acc, ch) => acc + ch.Lessons.length, 0),
        exercises: exerciseCount,
        quizzes: quizCount
      },
      chapters: course.Chapters.map(ch => ({
        id: ch.ChapterID, title: ch.Title, progress: `${ch.Lessons.length} bài`,
        lessons: ch.Lessons.map(lesson => {
          const completedStudents = [...(completedStudentsByLesson.get(lesson.LessonID)?.values() || [])];
          return {
            id: lesson.LessonID, title: lesson.Title, isDraft: lesson.Status !== 'Published',
            durationMinutes: lesson.DurationMinutes,
            completedStudentCount: completedStudents.length,
            completedStudents,
            content: lesson.ArticleContent || '',
            objectives: (() => {
              if (!lesson.Objectives) return [];
              try {
                const parsed = JSON.parse(lesson.Objectives);
                return Array.isArray(parsed) ? parsed : String(lesson.Objectives).split('\n').filter(Boolean);
              } catch {
                return String(lesson.Objectives).split('\n').filter(Boolean);
              }
            })(),
            codeExample: lesson.CodeExample || '',
            hasVideo: lesson.HasVideo,
            videoUrl: lesson.VideoUrl || '',
            hasSlide: lesson.HasSlide,
            slideUrl: lesson.SlideUrl || '',
            slideOriginalUrl: getUploadedSlideAsset(lesson.SlideUrl)
              ? getSlideRouteUrl(lesson.LessonID, getUploadedSlideAsset(lesson.SlideUrl), 'original')
              : '',
            exercises: lesson.Exercises.map(ex => ({ id: ex.ExerciseID, title: ex.Title }))
          };
        })
      }))
    };
    res.status(200).json({ success: true, data: formattedData, courses: courseOptions });
  } catch (error) {
    console.error('Lỗi tải dữ liệu quản lý khóa học:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

// POST: TẠO KHÓA HỌC MỚI
const createCourse = async (req, res) => {
  try {
    const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
    const description = typeof req.body.description === 'string' ? req.body.description.trim() : '';
    if (!title || title.length > 200) {
      return res.status(400).json({ success: false, message: 'Tên khóa học phải từ 1 đến 200 ký tự.' });
    }

    let category = null;
    if (req.body.categoryId !== undefined) {
      const categoryId = parseCategoryId(req.body.categoryId);
      if (!categoryId) {
        return res.status(400).json({ success: false, message: 'Danh mục khóa học không hợp lệ.' });
      }
      category = await prisma.categories.findUnique({
        where: { CategoryID: categoryId },
        select: { CategoryID: true }
      });
      if (!category) {
        return res.status(400).json({ success: false, message: 'Danh mục khóa học không tồn tại.' });
      }
    } else {
      category = await prisma.categories.findFirst();
      if (!category) {
        category = await prisma.categories.create({
          data: { CategoryName: 'Lập trình cơ bản', Description: 'Danh mục mặc định' }
        });
      }
    }

    const newCourse = await prisma.courses.create({
      data: {
        Title: title,
        Description: description || null,
        InstructorID: req.user.userId,
        CategoryID: category.CategoryID,
        Status: 'Draft'
      },
      select: { CourseID: true, Title: true }
    });
    return res.status(201).json({
      success: true,
      message: 'Đã tạo khóa học.',
      data: { id: newCourse.CourseID, CourseID: newCourse.CourseID, title: newCourse.Title }
    });
  } catch (error) {
    console.error('Lỗi tạo khóa học:', error);
    return res.status(500).json({ success: false, message: 'Không thể tạo khóa học.' });
  }
};

const getTeacherCategories = async (req, res) => {
  try {
    const categories = await prisma.categories.findMany({
      orderBy: { CategoryName: 'asc' },
      select: {
        CategoryID: true,
        CategoryName: true,
        Description: true,
        _count: { select: { Courses: true } }
      }
    });
    return res.status(200).json({
      success: true,
      categories: categories.map((category) => ({
        id: category.CategoryID,
        name: category.CategoryName,
        description: category.Description || '',
        courseCount: category._count.Courses
      }))
    });
  } catch (error) {
    return handleCategoryError(res, error, 'Không thể tải danh mục.');
  }
};

const createTeacherCategory = async (req, res) => {
  try {
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const description = typeof req.body.description === 'string' ? req.body.description.trim() : '';
    if (!name || name.length > 100) {
      return res.status(400).json({ success: false, message: 'Tên danh mục là bắt buộc và tối đa 100 ký tự.' });
    }

    const categories = await prisma.categories.findMany({
      select: { CategoryID: true, CategoryName: true }
    });
    if (categories.some((category) => normalizeCategoryName(category.CategoryName) === normalizeCategoryName(name))) {
      return res.status(409).json({ success: false, message: 'Tên danh mục đã tồn tại.' });
    }

    const category = await prisma.categories.create({
      data: { CategoryName: name, Description: description || null }
    });
    return res.status(201).json({
      success: true,
      message: 'Đã thêm danh mục.',
      data: { id: category.CategoryID, name: category.CategoryName, description: category.Description || '', courseCount: 0 }
    });
  } catch (error) {
    return handleCategoryError(res, error, 'Không thể thêm danh mục.');
  }
};

const updateTeacherCategory = async (req, res) => {
  try {
    const categoryId = parseCategoryId(req.params.id);
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const description = typeof req.body.description === 'string' ? req.body.description.trim() : '';
    if (!categoryId) {
      return res.status(400).json({ success: false, message: 'Mã danh mục không hợp lệ.' });
    }
    if (!name || name.length > 100) {
      return res.status(400).json({ success: false, message: 'Tên danh mục là bắt buộc và tối đa 100 ký tự.' });
    }

    const currentCategory = await prisma.categories.findUnique({ where: { CategoryID: categoryId } });
    if (!currentCategory) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy danh mục.' });
    }

    const duplicates = await prisma.categories.findMany({
      where: { CategoryID: { not: categoryId } },
      select: { CategoryName: true }
    });
    if (duplicates.some((category) => normalizeCategoryName(category.CategoryName) === normalizeCategoryName(name))) {
      return res.status(409).json({ success: false, message: 'Tên danh mục đã tồn tại.' });
    }

    const category = await prisma.categories.update({
      where: { CategoryID: categoryId },
      data: { CategoryName: name, Description: description || null }
    });
    return res.status(200).json({
      success: true,
      message: 'Đã cập nhật danh mục.',
      data: { id: category.CategoryID, name: category.CategoryName, description: category.Description || '' }
    });
  } catch (error) {
    return handleCategoryError(res, error, 'Không thể cập nhật danh mục.');
  }
};

const deleteTeacherCategory = async (req, res) => {
  try {
    const categoryId = parseCategoryId(req.params.id);
    if (!categoryId) {
      return res.status(400).json({ success: false, message: 'Mã danh mục không hợp lệ.' });
    }

    const category = await prisma.categories.findUnique({
      where: { CategoryID: categoryId },
      include: { _count: { select: { Courses: true } } }
    });
    if (!category) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy danh mục.' });
    }
    if (category._count.Courses > 0) {
      return res.status(409).json({
        success: false,
        message: 'Danh mục đang chứa khóa học. Hãy chuyển các khóa học sang danh mục khác trước khi xóa.'
      });
    }

    await prisma.categories.delete({ where: { CategoryID: categoryId } });
    return res.status(200).json({ success: true, message: 'Đã xóa danh mục.' });
  } catch (error) {
    return handleCategoryError(res, error, 'Không thể xóa danh mục.');
  }
};

const updateCourse = async (req, res) => {
  try {
    const courseId = Number.parseInt(req.params.id, 10);
    const { title, description, categoryId } = req.body || {};
    if (!Number.isInteger(courseId) || courseId <= 0) {
      return res.status(400).json({ success: false, message: 'ID khóa học không hợp lệ.' });
    }

    const data = {};
    if (title !== undefined) {
      if (typeof title !== 'string' || !title.trim() || title.trim().length > 200) {
        return res.status(400).json({ success: false, message: 'Tên khóa học phải từ 1 đến 200 ký tự.' });
      }
      data.Title = title.trim();
    }
    if (description !== undefined) {
      if (typeof description !== 'string') {
        return res.status(400).json({ success: false, message: 'Mô tả khóa học không hợp lệ.' });
      }
      data.Description = description.trim() || null;
    }
    if (categoryId !== undefined) {
      const parsedCategoryId = Number(categoryId);
      if (!Number.isSafeInteger(parsedCategoryId) || parsedCategoryId <= 0) {
        return res.status(400).json({ success: false, message: 'Danh mục khóa học không hợp lệ.' });
      }
      const category = await prisma.categories.findUnique({
        where: { CategoryID: parsedCategoryId },
        select: { CategoryID: true }
      });
      if (!category) {
        return res.status(400).json({ success: false, message: 'Danh mục khóa học không tồn tại.' });
      }
      data.CategoryID = parsedCategoryId;
    }
    if (Object.keys(data).length === 0) {
      return res.status(400).json({ success: false, message: 'Không có thông tin khóa học cần cập nhật.' });
    }

    const ownedCourse = await prisma.courses.findFirst({
      where: { CourseID: courseId, InstructorID: req.user.userId },
      select: { CourseID: true }
    });
    if (!ownedCourse) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy khóa học thuộc quyền quản lý của bạn.' });
    }
    const updated = await prisma.courses.update({
      where: { CourseID: courseId },
      data,
      select: { CourseID: true, Title: true, Description: true, CategoryID: true }
    });
    return res.status(200).json({ success: true, data: updated });
  } catch (error) {
    console.error('Lỗi cập nhật khóa học:', error);
    return res.status(500).json({ success: false, message: 'Không thể cập nhật khóa học.' });
  }
};

const updateCourseStatus = async (req, res) => {
  try {
    const courseId = Number.parseInt(req.params.id, 10);
    const { status } = req.body || {};
    if (
      !Number.isInteger(courseId) ||
      courseId <= 0 ||
      !['Draft', 'Published'].includes(status)
    ) {
      return res.status(400).json({ success: false, message: 'Trạng thái khóa học không hợp lệ.' });
    }
    const course = await prisma.courses.findFirst({
      where: { CourseID: courseId, InstructorID: req.user.userId },
      select: { CourseID: true }
    });
    if (!course) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy khóa học thuộc quyền quản lý của bạn.' });
    }
    const updated = await prisma.courses.update({
      where: { CourseID: courseId },
      data: { Status: status },
      select: { CourseID: true, Status: true }
    });
    return res.status(200).json({
      success: true,
      data: { id: updated.CourseID, status: updated.Status }
    });
  } catch (error) {
    console.error('Lỗi cập nhật trạng thái khóa học:', error);
    return res.status(500).json({ success: false, message: 'Không thể cập nhật trạng thái khóa học.' });
  }
};

const deleteCourse = async (req, res) => {
  try {
    const courseId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(courseId) || courseId <= 0) {
      return res.status(400).json({ success: false, message: 'ID khóa học không hợp lệ.' });
    }
    const course = await prisma.courses.findFirst({
      where: { CourseID: courseId, InstructorID: req.user.userId },
      select: {
        CourseID: true,
        Chapters: {
          select: {
            Lessons: {
              select: {
                LessonID: true,
                SlideUrl: true,
                Exercises: { select: { ExerciseID: true } }
              }
            }
          }
        },
        KnowledgeTopics: {
          select: { Exercises: { select: { ExerciseID: true } } }
        }
      }
    });
    if (!course) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy khóa học thuộc quyền quản lý của bạn.' });
    }

    const lessonIds = course.Chapters.flatMap((chapter) => chapter.Lessons.map((lesson) => lesson.LessonID));
    const exerciseIds = [...new Set([
      ...course.Chapters.flatMap((chapter) =>
        chapter.Lessons.flatMap((lesson) => lesson.Exercises.map((exercise) => exercise.ExerciseID))
      ),
      ...course.KnowledgeTopics.flatMap((topic) =>
        topic.Exercises.map((exercise) => exercise.ExerciseID)
      )
    ])];
    const [enrollmentCount, activityCount, pathCount, profileCount, statsCount, topicProgressCount, attemptCount] =
      await Promise.all([
        prisma.enrollments.count({ where: { CourseID: courseId } }),
        prisma.learningActivities.count({
          where: {
            OR: [
              { CourseID: courseId },
              ...(lessonIds.length ? [{ LessonID: { in: lessonIds } }] : []),
              ...(exerciseIds.length ? [{ ExerciseID: { in: exerciseIds } }] : [])
            ]
          }
        }),
        prisma.learningPaths.count({ where: { CourseID: courseId } }),
        prisma.learningProfiles.count({ where: { CourseID: courseId } }),
        prisma.studentLearningStats.count({ where: { CourseID: courseId } }),
        prisma.studentTopicProgress.count({ where: { KnowledgeTopics: { CourseID: courseId } } }),
        prisma.testAttempts.count({ where: { ExerciseID: { in: exerciseIds } } })
      ]);
    if (
      enrollmentCount > 0 ||
      activityCount > 0 ||
      pathCount > 0 ||
      profileCount > 0 ||
      statsCount > 0 ||
      topicProgressCount > 0 ||
      attemptCount > 0
    ) {
      return res.status(409).json({
        success: false,
        message: 'Không thể xóa khóa học đã có ghi danh hoặc lịch sử học tập. Bạn có thể chuyển khóa học về Draft để ẩn.'
      });
    }

    await prisma.$transaction(async (tx) => {
      if (lessonIds.length) {
        await tx.lessonTopics.deleteMany({ where: { LessonID: { in: lessonIds } } });
      }
      if (exerciseIds.length) {
        await tx.testQuestions.deleteMany({ where: { ExerciseID: { in: exerciseIds } } });
        await tx.exercises.deleteMany({ where: { ExerciseID: { in: exerciseIds } } });
      }
      if (lessonIds.length) {
        await tx.lessons.deleteMany({ where: { LessonID: { in: lessonIds } } });
      }
      await tx.knowledgeTopics.deleteMany({ where: { CourseID: courseId } });
      await tx.chapters.deleteMany({ where: { CourseID: courseId } });
      await tx.courses.delete({ where: { CourseID: courseId } });
    });

    for (const lesson of course.Chapters.flatMap((chapter) => chapter.Lessons)) {
      const asset = getUploadedSlideAsset(lesson.SlideUrl);
      if (!asset) continue;
      try {
        await removeLessonSlide(lesson.LessonID, asset);
      } catch (cleanupError) {
        console.error('Lỗi dọn slide sau khi xóa khóa học:', cleanupError);
      }
    }
    return res.status(200).json({ success: true, message: 'Đã xóa khóa học.' });
  } catch (error) {
    console.error('Lỗi xóa khóa học:', error);
    return res.status(500).json({ success: false, message: 'Không thể xóa khóa học.' });
  }
};

const reorderChapters = async (req, res) => {
  try {
    const courseId = Number.parseInt(req.params.id, 10);
    const chapterIds = req.body?.chapterIds;
    if (
      !Number.isInteger(courseId) ||
      courseId <= 0 ||
      !Array.isArray(chapterIds) ||
      chapterIds.some((id) => !Number.isSafeInteger(id) || id <= 0) ||
      new Set(chapterIds).size !== chapterIds.length
    ) {
      return res.status(400).json({ success: false, message: 'Danh sách thứ tự chương không hợp lệ.' });
    }

    const course = await prisma.courses.findFirst({
      where: { CourseID: courseId, InstructorID: req.user.userId },
      select: { Chapters: { select: { ChapterID: true } } }
    });
    if (!course) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy khóa học thuộc quyền quản lý của bạn.' });
    }
    const existingIds = course.Chapters.map((chapter) => chapter.ChapterID);
    if (
      existingIds.length !== chapterIds.length ||
      existingIds.some((id) => !chapterIds.includes(id))
    ) {
      return res.status(400).json({ success: false, message: 'Thứ tự phải chứa đủ các chương của khóa học.' });
    }

    await prisma.$transaction(
      chapterIds.map((chapterId, index) =>
        prisma.chapters.update({
          where: { ChapterID: chapterId },
          data: { OrderIndex: index + 1 }
        })
      )
    );
    return res.status(200).json({ success: true, message: 'Đã cập nhật thứ tự chương.' });
  } catch (error) {
    console.error('Lỗi sắp xếp chương:', error);
    return res.status(500).json({ success: false, message: 'Không thể cập nhật thứ tự chương.' });
  }
};

const reorderLessons = async (req, res) => {
  try {
    const chapterId = Number.parseInt(req.params.id, 10);
    const lessonIds = req.body?.lessonIds;
    if (
      !Number.isInteger(chapterId) ||
      chapterId <= 0 ||
      !Array.isArray(lessonIds) ||
      lessonIds.some((id) => !Number.isSafeInteger(id) || id <= 0) ||
      new Set(lessonIds).size !== lessonIds.length
    ) {
      return res.status(400).json({ success: false, message: 'Danh sách thứ tự bài học không hợp lệ.' });
    }

    const chapter = await prisma.chapters.findFirst({
      where: {
        ChapterID: chapterId,
        Courses: { InstructorID: req.user.userId }
      },
      select: { Lessons: { select: { LessonID: true } } }
    });
    if (!chapter) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy chương thuộc quyền quản lý của bạn.' });
    }
    const existingIds = chapter.Lessons.map((lesson) => lesson.LessonID);
    if (
      existingIds.length !== lessonIds.length ||
      existingIds.some((id) => !lessonIds.includes(id))
    ) {
      return res.status(400).json({ success: false, message: 'Thứ tự phải chứa đủ bài học của chương.' });
    }

    await prisma.$transaction(
      lessonIds.map((lessonId, index) =>
        prisma.lessons.update({
          where: { LessonID: lessonId },
          data: { OrderIndex: index + 1 }
        })
      )
    );
    return res.status(200).json({ success: true, message: 'Đã cập nhật thứ tự bài học.' });
  } catch (error) {
    console.error('Lỗi sắp xếp bài học:', error);
    return res.status(500).json({ success: false, message: 'Không thể cập nhật thứ tự bài học.' });
  }
};

// POST: TẠO CHAPTER MỚI
const createChapter = async (req, res) => {
  try {
    const courseId = Number(req.body?.courseId);
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    if (!Number.isSafeInteger(courseId) || courseId <= 0 || !title) {
      return res.status(400).json({ success: false, message: 'Khóa học và tên chương là bắt buộc.' });
    }
    const course = await prisma.courses.findFirst({
      where: { CourseID: courseId, InstructorID: req.user.userId },
      select: { CourseID: true }
    });
    if (!course) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy khóa học thuộc quyền quản lý của bạn.' });
    }

    // Đếm số chapter hiện có để tự động tăng số thứ tự (OrderIndex)
    const count = await prisma.chapters.count({ where: { CourseID: courseId } });
    
    const newChapter = await prisma.chapters.create({
      data: {
        CourseID: courseId,
        Title: title,
        OrderIndex: count + 1
      }
    });
    res.status(201).json({ success: true, data: newChapter });
  } catch (error) {
    console.error('Lỗi tạo Chapter:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

// POST: TẠO BÀI HỌC MỚI (LESSON)
const createLesson = async (req, res) => {
  try {
    const chapterId = Number(req.body?.chapterId);
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    if (!Number.isSafeInteger(chapterId) || chapterId <= 0 || !title) {
      return res.status(400).json({ success: false, message: 'Chương và tên bài học là bắt buộc.' });
    }
    const chapter = await prisma.chapters.findFirst({
      where: {
        ChapterID: chapterId,
        Courses: { InstructorID: req.user.userId }
      },
      select: { ChapterID: true }
    });
    if (!chapter) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy chương thuộc quyền quản lý của bạn.' });
    }

    const count = await prisma.lessons.count({ where: { ChapterID: chapterId } });
    
    const newLesson = await prisma.lessons.create({
      data: {
        ChapterID: chapterId,
        Title: title,
        OrderIndex: count + 1,
        // BẢN VÁ 2: Tuân thủ cấu trúc cột HasArticle thay vì LessonType
        HasArticle: true,
        HasVideo: false,
        HasSlide: false,
        DurationMinutes: 0,
        Status: 'Draft',
        ArticleContent: '<p>Đây là nội dung bài học mới. Nhấn vào nút "Sửa" để thay đổi.</p>'
      }
    });
    res.status(201).json({ success: true, data: newLesson });
  } catch (error) {
    console.error('Lỗi tạo Bài học:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};



// PUT: ĐỔI TÊN CHAPTER
const updateChapter = async (req, res) => {
  try {
    const chapterId = Number.parseInt(req.params.id, 10);
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    if (!Number.isInteger(chapterId) || chapterId <= 0 || !title) {
      return res.status(400).json({ success: false, message: 'ID chương và tên chương hợp lệ là bắt buộc.' });
    }
    const chapter = await prisma.chapters.findFirst({
      where: { ChapterID: chapterId, Courses: { InstructorID: req.user.userId } },
      select: { ChapterID: true }
    });
    if (!chapter) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy chương thuộc quyền quản lý của bạn.' });
    }
    const updated = await prisma.chapters.update({
      where: { ChapterID: chapterId },
      data: { Title: title }
    });
    res.status(200).json({ success: true, data: updated });
  } catch (error) {
    console.error('Lỗi tải dữ liệu quản lý khóa học:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

// DELETE: XÓA CHAPTER (Tự động xóa luôn các bài học bên trong nhờ CASCADE)
const deleteChapter = async (req, res) => {
  try {
    const chapterId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(chapterId) || chapterId <= 0) {
      return res.status(400).json({ success: false, message: 'ID chương không hợp lệ.' });
    }
    const chapter = await prisma.chapters.findUnique({
      where: { ChapterID: chapterId },
      select: {
        Courses: { select: { InstructorID: true } },
        Lessons: { select: { LessonID: true, SlideUrl: true } }
      }
    });
    if (!chapter || chapter.Courses.InstructorID !== req.user.userId) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy chương thuộc khóa học của bạn.' });
    }
    await prisma.chapters.delete({ where: { ChapterID: chapterId } });
    for (const lesson of chapter.Lessons) {
      const asset = getUploadedSlideAsset(lesson.SlideUrl);
      if (!asset) continue;
      try {
        await removeLessonSlide(lesson.LessonID, asset);
      } catch (cleanupError) {
        console.error('Lỗi dọn slide sau khi xóa chương:', cleanupError);
      }
    }
    res.status(200).json({ success: true, message: 'Đã xóa chapter' });
  } catch (error) {
    console.error('Lỗi xóa chương:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};


const updateLessonStatus = async (req, res) => {
  try {
    const lessonId = Number.parseInt(req.params.id, 10);
    const { status } = req.body || {};
    if (!Number.isInteger(lessonId) || lessonId <= 0 || !['Draft', 'Published'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Trạng thái bài học không hợp lệ.' });
    }

    const lesson = await prisma.lessons.findUnique({
      where: { LessonID: lessonId },
      select: {
        Chapters: { select: { Courses: { select: { InstructorID: true } } } }
      }
    });
    if (!lesson || lesson.Chapters.Courses.InstructorID !== req.user.userId) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy bài học thuộc khóa học của bạn.' });
    }

    const updated = await prisma.lessons.update({
      where: { LessonID: lessonId },
      data: { Status: status },
      select: { LessonID: true, Status: true }
    });
    return res.status(200).json({
      success: true,
      data: { id: updated.LessonID, status: updated.Status, isDraft: updated.Status === 'Draft' }
    });
  } catch (error) {
    console.error('Lỗi cập nhật trạng thái bài học:', error);
    return res.status(500).json({ success: false, message: 'Không thể cập nhật trạng thái bài học.' });
  }
};

// PUT: CẬP NHẬT BÀI HỌC (Đổi tên hoặc Đổi nội dung)
const updateLesson = async (req, res) => {
  try {
    const lessonId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(lessonId) || lessonId <= 0) {
      return res.status(400).json({ success: false, message: 'ID bài học không hợp lệ.' });
    }

    const lesson = await prisma.lessons.findUnique({
      where: { LessonID: lessonId },
      select: {
        Status: true,
        Chapters: { select: { Courses: { select: { InstructorID: true } } } }
      }
    });
    if (!lesson || lesson.Chapters.Courses.InstructorID !== req.user.userId) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy bài học thuộc khóa học của bạn.' });
    }

    const { title, content, objectives, codeExample, videoUrl, slideUrl, durationMinutes } = req.body || {};
    const hasLessonChanges = [title, content, objectives, codeExample, videoUrl, slideUrl, durationMinutes]
      .some(value => value !== undefined);
    if (lesson.Status === 'Published' && hasLessonChanges) {
      return res.status(409).json({
        success: false,
        message: 'Hãy chuyển bài học về Draft trước khi chỉnh sửa nội dung.'
      });
    }

    const dataToUpdate = {};
    if (title !== undefined) dataToUpdate.Title = title;
    if (content !== undefined) dataToUpdate.ArticleContent = content;
    if (objectives !== undefined) dataToUpdate.Objectives = JSON.stringify(objectives); // Lưu dạng JSON
    if (codeExample !== undefined) dataToUpdate.CodeExample = codeExample;
    if (durationMinutes !== undefined) {
      if (!Number.isInteger(durationMinutes) || durationMinutes < 0) {
        return res.status(400).json({ success: false, message: 'Thời lượng bài học phải là số phút nguyên không âm.' });
      }
      dataToUpdate.DurationMinutes = durationMinutes;
    }

    for (const [field, value] of [['videoUrl', videoUrl], ['slideUrl', slideUrl]]) {
      if (value === undefined) continue;
      if (typeof value !== 'string' || value.length > 500) {
        return res.status(400).json({ success: false, message: 'Liên kết media không được vượt quá 500 ký tự.' });
      }
      const trimmedUrl = value.trim();
      if (trimmedUrl) {
        try {
          const parsedUrl = new URL(trimmedUrl);
          if (!['http:', 'https:'].includes(parsedUrl.protocol)) throw new Error('Unsupported protocol');
        } catch {
          return res.status(400).json({
            success: false,
            message: field === 'videoUrl'
              ? 'Liên kết video phải là URL http hoặc https hợp lệ.'
              : 'Liên kết slide phải là URL http hoặc https hợp lệ.'
          });
        }
      }

      if (field === 'videoUrl') {
        dataToUpdate.VideoUrl = trimmedUrl || null;
        dataToUpdate.HasVideo = Boolean(trimmedUrl);
      } else {
        dataToUpdate.SlideUrl = trimmedUrl || null;
        dataToUpdate.HasSlide = Boolean(trimmedUrl);
      }
    }

    const currentLesson = await prisma.lessons.findUnique({
      where: { LessonID: lessonId },
      select: { SlideUrl: true }
    });
    const updated = await prisma.lessons.update({
      where: { LessonID: lessonId },
      data: dataToUpdate
    });
    const previousAsset = getUploadedSlideAsset(currentLesson?.SlideUrl);
    if (previousAsset && slideUrl !== undefined && updated.SlideUrl !== currentLesson.SlideUrl) {
      try {
        await removeLessonSlide(lessonId, previousAsset);
      } catch (cleanupError) {
        console.error('Lỗi dọn slide cũ sau khi thay liên kết:', cleanupError);
      }
    }
    res.status(200).json({
      success: true,
      data: {
        id: updated.LessonID,
        videoUrl: updated.VideoUrl || '',
        hasVideo: updated.HasVideo,
        slideUrl: updated.SlideUrl || '',
        slideOriginalUrl: getUploadedSlideAsset(updated.SlideUrl)
          ? getSlideRouteUrl(lessonId, getUploadedSlideAsset(updated.SlideUrl), 'original')
          : '',
        hasSlide: updated.HasSlide
      }
    });
  } catch (error) {
    console.error('Lỗi cập nhật bài học:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

const uploadLessonSlide = async (req, res) => {
  const lessonId = Number.parseInt(req.params.id, 10);
  if (!Number.isInteger(lessonId) || lessonId <= 0) {
    return res.status(400).json({ success: false, message: 'ID bài học không hợp lệ.' });
  }
  if (!req.file) {
    return res.status(400).json({ success: false, message: 'Vui lòng chọn tệp .ppt hoặc .pptx.' });
  }
  const slideExtension = getSlideExtension(req.file.originalname);
  if (
    req.file.size > MAX_SLIDE_SIZE ||
    !hasValidSlideSignature(req.file.buffer, slideExtension)
  ) {
    return res.status(400).json({ success: false, message: 'Tệp PowerPoint không hợp lệ hoặc vượt quá 25 MB.' });
  }

  let uploadedSlide;
  try {
    const lesson = await prisma.lessons.findUnique({
      where: { LessonID: lessonId },
      select: {
        Status: true,
        SlideUrl: true,
        Chapters: { select: { Courses: { select: { InstructorID: true } } } }
      }
    });
    if (!lesson || lesson.Chapters.Courses.InstructorID !== req.user.userId) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy bài học thuộc khóa học của bạn.' });
    }
    if (lesson.Status !== 'Draft') {
      return res.status(409).json({ success: false, message: 'Hãy chuyển bài học về Draft trước khi chỉnh sửa slide.' });
    }

    uploadedSlide = await createLessonSlide(lessonId, req.file.buffer, req.file.originalname);
    const savedLesson = await prisma.lessons.update({
      where: { LessonID: lessonId },
      data: { SlideUrl: uploadedSlide.slideUrl, HasSlide: true },
      select: { LessonID: true, SlideUrl: true, HasSlide: true }
    });

    const previousAsset = getUploadedSlideAsset(lesson.SlideUrl);
    if (previousAsset && previousAsset !== uploadedSlide.asset) {
      try {
        await removeLessonSlide(lessonId, previousAsset);
      } catch (cleanupError) {
        console.error('Lỗi dọn slide cũ sau khi thay tệp:', cleanupError);
      }
    }

    return res.status(201).json({
      success: true,
      message: 'Đã tải slide lên và chuyển đổi sang PDF.',
      data: {
        lessonId: savedLesson.LessonID,
        slideUrl: savedLesson.SlideUrl,
        originalUrl: getSlideRouteUrl(lessonId, uploadedSlide.asset, 'original')
      }
    });
  } catch (error) {
    if (uploadedSlide) {
      try {
        await removeLessonSlide(lessonId, uploadedSlide.asset);
      } catch (cleanupError) {
        console.error('Lỗi dọn tệp slide tải lên không thành công:', cleanupError);
      }
    }
    console.error('Lỗi tải/chuyển đổi slide:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Không thể tải hoặc chuyển đổi tệp slide.'
    });
  }
};

const getTeacherLessonSlide = async (req, res) => {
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
        HasSlide: true,
        SlideUrl: true,
        Chapters: { select: { Courses: { select: { InstructorID: true } } } }
      }
    });
    if (!lesson || lesson.Chapters.Courses.InstructorID !== req.user.userId) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy bài học thuộc khóa học của bạn.' });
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
    console.error('Lỗi đọc slide cho giảng viên:', error);
    return res.status(500).json({ success: false, message: 'Không thể mở tệp slide.' });
  }
};

// DELETE: XÓA BÀI HỌC
const deleteLesson = async (req, res) => {
  try {
    const lessonId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(lessonId) || lessonId <= 0) {
      return res.status(400).json({ success: false, message: 'ID bài học không hợp lệ.' });
    }
    const lesson = await prisma.lessons.findUnique({
      where: { LessonID: lessonId },
      select: {
        SlideUrl: true,
        Chapters: { select: { Courses: { select: { InstructorID: true } } } }
      }
    });
    if (!lesson || lesson.Chapters.Courses.InstructorID !== req.user.userId) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy bài học thuộc khóa học của bạn.' });
    }
    await prisma.lessons.delete({ where: { LessonID: lessonId } });
    const asset = getUploadedSlideAsset(lesson.SlideUrl);
    if (asset) {
      try {
        await removeLessonSlide(lessonId, asset);
      } catch (cleanupError) {
        console.error('Lỗi dọn slide sau khi xóa bài học:', cleanupError);
      }
    }
    res.status(200).json({ success: true, message: 'Đã xóa bài học' });
  } catch (error) {
    console.error('Lỗi xóa bài học:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

// POST: TẠO BÀI TẬP MỚI

module.exports = {
  getTeacherCourseManagement, createCourse, getTeacherCategories, createTeacherCategory, updateTeacherCategory, deleteTeacherCategory, updateCourse, updateCourseStatus, deleteCourse, reorderChapters, reorderLessons, createChapter, createLesson, updateChapter, deleteChapter, updateLessonStatus, updateLesson, uploadLessonSlide, getTeacherLessonSlide, deleteLesson
};
