const { prisma } = require('./student.shared');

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

module.exports = {
  getStudentNotifications,
  markAllStudentNotificationsRead,
  markStudentNotificationRead
};