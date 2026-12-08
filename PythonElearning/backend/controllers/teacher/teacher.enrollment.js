const { prisma, Prisma } = require('./teacher.shared');

const getEnrollments = async (req, res) => {
  try {
    const teacherId = req.user.userId;
    const requestedCourseId = req.query.courseId === undefined
      ? null
      : Number(req.query.courseId);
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
    if (requestedCourseId && !courses.some((course) => course.CourseID === requestedCourseId)) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy khóa học thuộc quyền quản lý của bạn.' });
    }
    // Lấy tất cả enrollments thuộc về các khóa học do giảng viên này dạy
    const enrollments = await prisma.enrollments.findMany({
      where: {
        ...(requestedCourseId ? { CourseID: requestedCourseId } : {}),
        Courses: { InstructorID: teacherId }
      },
      include: {
        Users: { select: { FullName: true, Email: true, StudentID: true } },
        Courses: { select: { CourseID: true, Title: true } }
      },
      orderBy: { EnrolledAt: 'desc' } // Mới nhất lên đầu
    });

    // Format lại dữ liệu cho Frontend dễ dùng
    const formattedData = enrollments.map(en => ({
      id: en.EnrollmentID,
      studentUserId: en.UserID,
      studentName: en.Users?.FullName || 'Chưa cập nhật',
      email: en.Users?.Email,
      studentId: en.Users?.StudentID || 'Chưa có MSSV',
      courseId: en.CourseID,
      courseTitle: en.Courses?.Title,
      status: en.Status,
      enrollmentDate: en.EnrolledAt,
    }));

    res.status(200).json({
      success: true,
      data: formattedData,
      courses: courses.map((course) => ({ id: course.CourseID, title: course.Title }))
    });
  } catch (error) {
    console.error('Lỗi lấy danh sách đăng ký:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

const addStudentToCourse = async (req, res) => {
  try {
    const courseId = Number(req.params.courseId);
    const studentId = typeof req.body?.studentId === 'string' ? req.body.studentId.trim() : '';
    if (!Number.isInteger(courseId) || courseId <= 0 || !studentId) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập mã sinh viên hợp lệ.' });
    }
    const course = await prisma.courses.findFirst({
      where: { CourseID: courseId, InstructorID: req.user.userId },
      select: { CourseID: true }
    });
    if (!course) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy khóa học thuộc quyền quản lý của bạn.' });
    }

    const user = await prisma.users.findUnique({
      where: { StudentID: studentId },
      select: {
        UserID: true,
        Roles: { select: { RoleName: true } }
      }
    });
    if (!user || !['student', 'sinh vien'].includes(
      String(user.Roles.RoleName || '')
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
    )) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy học viên theo mã sinh viên.' });
    }

    const existing = await prisma.enrollments.findUnique({
      where: { UserID_CourseID: { UserID: user.UserID, CourseID: courseId } },
      select: { EnrollmentID: true, Status: true }
    });
    if (existing?.Status === 'Active') {
      return res.status(409).json({ success: false, message: 'Học viên đã có quyền truy cập khóa học này.' });
    }

    const enrollment = existing
      ? await prisma.enrollments.update({
          where: { EnrollmentID: existing.EnrollmentID },
          data: { Status: 'Active' }
        })
      : await prisma.enrollments.create({
          data: { UserID: user.UserID, CourseID: courseId, Status: 'Active' }
        });
    return res.status(200).json({
      success: true,
      message: 'Đã thêm học viên vào khóa học.',
      data: { id: enrollment.EnrollmentID, status: enrollment.Status }
    });
  } catch (error) {
    console.error('Lỗi thêm học viên vào khóa học:', error);
    return res.status(500).json({ success: false, message: 'Không thể thêm học viên vào khóa học.' });
  }
};

const removeStudentFromCourse = async (req, res) => {
  try {
    const enrollmentId = Number(req.params.id);
    if (!Number.isInteger(enrollmentId) || enrollmentId <= 0) {
      return res.status(400).json({ success: false, message: 'ID ghi danh không hợp lệ.' });
    }
    const enrollment = await prisma.enrollments.findFirst({
      where: {
        EnrollmentID: enrollmentId,
        Courses: { InstructorID: req.user.userId }
      },
      select: { EnrollmentID: true, Status: true }
    });
    if (!enrollment) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy ghi danh thuộc khóa học của bạn.' });
    }
    if (enrollment.Status === 'Removed') {
      return res.status(409).json({ success: false, message: 'Học viên đã bị thu hồi quyền truy cập khóa học.' });
    }
    await prisma.enrollments.update({
      where: { EnrollmentID: enrollmentId },
      data: { Status: 'Removed' }
    });
    return res.status(200).json({
      success: true,
      message: 'Đã thu hồi quyền truy cập; lịch sử học tập được giữ nguyên.'
    });
  } catch (error) {
    console.error('Lỗi thu hồi học viên khỏi khóa học:', error);
    return res.status(500).json({ success: false, message: 'Không thể thu hồi quyền truy cập học viên.' });
  }
};

const getNotificationCourses = async (req, res) => {
  try {
    const courses = await prisma.courses.findMany({
      where: { InstructorID: req.user.userId },
      select: {
        CourseID: true,
        Title: true,
        _count: { select: { Enrollments: { where: { Status: 'Active' } } } }
      },
      orderBy: { Title: 'asc' }
    });
    res.status(200).json({
      success: true,
      data: courses.map((course) => ({
        id: course.CourseID,
        title: course.Title,
        activeStudentCount: course._count.Enrollments
      }))
    });
  } catch (error) {
    console.error('Lỗi lấy khóa học gửi thông báo:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

const getNotificationRecipients = async (req, res) => {
  try {
    const courseId = Number.parseInt(req.params.courseId, 10);
    const course = await prisma.courses.findFirst({
      where: { CourseID: courseId, InstructorID: req.user.userId },
      select: { CourseID: true }
    });
    if (!course) return res.status(404).json({ success: false, message: 'Không tìm thấy khóa học' });

    const enrollments = await prisma.enrollments.findMany({
      where: { CourseID: courseId, Status: 'Active' },
      select: {
        UserID: true,
        Users: { select: { FullName: true, Email: true, StudentID: true } }
      },
      orderBy: { Users: { FullName: 'asc' } }
    });
    res.status(200).json({
      success: true,
      data: enrollments.map((enrollment) => ({
        id: enrollment.UserID,
        name: enrollment.Users.FullName,
        email: enrollment.Users.Email,
        studentId: enrollment.Users.StudentID
      }))
    });
  } catch (error) {
    console.error('Lỗi lấy danh sách người nhận thông báo:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

const sendCourseNotification = async (req, res) => {
  try {
    const courseId = Number(req.body.courseId);
    const { title, message, recipientIds, notificationType, actionLabel, actionUrl } = req.body;
    const allowedNotificationTypes = ['AI', 'Quiz', 'Lesson', 'Exercise', 'Course', 'General'];
    const hasActionLabel = actionLabel !== undefined && actionLabel !== null;
    const hasActionUrl = actionUrl !== undefined && actionUrl !== null;
    const hasAction = hasActionLabel && hasActionUrl;
    if (
      !Number.isInteger(courseId) ||
      typeof title !== 'string' ||
      !title.trim() ||
      title.trim().length > 200 ||
      typeof message !== 'string' ||
      !message.trim() ||
      !Array.isArray(recipientIds) ||
      !allowedNotificationTypes.includes(notificationType) ||
      (hasActionLabel !== hasActionUrl) ||
      (hasAction && (
        typeof actionLabel !== 'string' ||
        !actionLabel.trim() ||
        actionLabel.trim().length > 100 ||
        typeof actionUrl !== 'string' ||
        actionUrl.length > 500 ||
        !/^\/student(?:\/[a-zA-Z0-9_-]+)*(?:\?[a-zA-Z0-9_=&%-]*)?$/.test(actionUrl)
      ))
    ) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập nội dung, loại thông báo và người nhận hợp lệ' });
    }

    const course = await prisma.courses.findFirst({
      where: { CourseID: courseId, InstructorID: req.user.userId },
      select: { CourseID: true }
    });
    if (!course) return res.status(404).json({ success: false, message: 'Không tìm thấy khóa học' });

    const userIds = [...new Set(recipientIds.map(Number))];
    if (!userIds.length || userIds.some((userId) => !Number.isInteger(userId) || userId <= 0)) {
      return res.status(400).json({ success: false, message: 'Vui lòng chọn ít nhất một học viên hợp lệ' });
    }

    const activeEnrollments = await prisma.enrollments.findMany({
      where: { CourseID: courseId, Status: 'Active', UserID: { in: userIds } },
      select: { UserID: true }
    });
    if (activeEnrollments.length !== userIds.length) {
      return res.status(400).json({ success: false, message: 'Danh sách người nhận có học viên không thuộc lớp đang hoạt động' });
    }

    const created = await prisma.notifications.createMany({
      data: userIds.map((userId) => ({
        UserID: userId,
        Title: title.trim(),
        Message: message.trim(),
        NotificationType: notificationType,
        ActionLabel: hasAction ? actionLabel.trim() : null,
        ActionUrl: hasAction ? actionUrl : null
      }))
    });
    res.status(201).json({
      success: true,
      message: `Đã gửi thông báo đến ${created.count} học viên`,
      data: { recipientCount: created.count }
    });
  } catch (error) {
    console.error('Lỗi gửi thông báo khóa học:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};

// PUT: DUYỆT HOẶC TỪ CHỐI ĐĂNG KÝ
const updateEnrollmentStatus = async (req, res) => {
  try {
    const enrollmentId = Number.parseInt(req.params.id, 10);
    const { status } = req.body || {};
    if (
      !Number.isInteger(enrollmentId) ||
      enrollmentId <= 0 ||
      !['Active', 'Rejected'].includes(status)
    ) {
      return res.status(400).json({ success: false, message: 'Thông tin cập nhật ghi danh không hợp lệ.' });
    }

    const enrollment = await prisma.enrollments.findFirst({
      where: {
        EnrollmentID: enrollmentId,
        Courses: { InstructorID: req.user.userId }
      },
      select: { EnrollmentID: true }
    });
    if (!enrollment) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy ghi danh thuộc khóa học của bạn.' });
    }

    await prisma.enrollments.update({
      where: { EnrollmentID: enrollmentId },
      data: { Status: status }
    });

    res.status(200).json({ success: true, message: 'Cập nhật trạng thái thành công' });
  } catch (error) {
    console.error('Lỗi cập nhật trạng thái đăng ký:', error);
    res.status(500).json({ success: false, message: 'Lỗi server' });
  }
};


module.exports = { getEnrollments, addStudentToCourse, removeStudentFromCourse, updateEnrollmentStatus, getNotificationCourses, getNotificationRecipients, sendCourseNotification };
