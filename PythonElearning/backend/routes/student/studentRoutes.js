const express = require('express');
const router = express.Router();
const { verifyToken, requireStudent } = require('../../middlewares/authMiddleware');
const { getDashboardData, getCourseData, getProfileData, getLessonDetail, getStudentLessonSlide, getExploreData, getExploreCourseDetail, getExploreEnrollmentStatus, recordLessonTime, completeLesson, enrollCourse, getExerciseDetail, getAllExercises, saveExerciseCodeDraft, getExerciseCodeDraft, executeCode, submitExercise, getStudentQuizzes, getStudentQuiz, submitStudentQuiz, getStudentResults, getStudentQuizResultDetail, getStudentNotifications, markAllStudentNotificationsRead, markStudentNotificationRead } = require('../../controllers/student/studentController');
const { generateLearningPath } = require('../../controllers/student/learningPathController');

router.get('/dashboard', verifyToken, requireStudent, getDashboardData);
router.get('/courses', verifyToken, requireStudent, getCourseData);
router.get('/profile', verifyToken, requireStudent, getProfileData);
router.get('/learn', verifyToken, requireStudent, getLessonDetail);
router.get('/explore', getExploreData);
router.get('/explore/:id', getExploreCourseDetail);
router.get('/explore/:id/enrollment', verifyToken, requireStudent, getExploreEnrollmentStatus);
router.post('/enroll', verifyToken, requireStudent, enrollCourse);
router.post('/learning-path/generate', verifyToken, requireStudent, generateLearningPath);
// API lấy chi tiết bài học
router.get('/lesson', verifyToken, requireStudent, getLessonDetail);
router.get('/lesson/:id/slides/:format', verifyToken, requireStudent, getStudentLessonSlide);
router.post('/lesson/:id/time', verifyToken, requireStudent, recordLessonTime);
router.post('/lesson/:id/complete', verifyToken, requireStudent, completeLesson);
router.get('/exercise', verifyToken, requireStudent, getExerciseDetail);
router.get('/exercise/:id/code/save', verifyToken, requireStudent, getExerciseCodeDraft);
router.post('/exercise/:id/code/save', verifyToken, requireStudent, saveExerciseCodeDraft);
router.get('/exercises', verifyToken, requireStudent, getAllExercises);
router.get('/quizzes', verifyToken, requireStudent, getStudentQuizzes);
router.get('/quiz/:id', verifyToken, requireStudent, getStudentQuiz);
router.post('/quiz/:id/submit', verifyToken, requireStudent, submitStudentQuiz);
router.get('/results', verifyToken, requireStudent, getStudentResults);
router.get('/results/:attemptId', verifyToken, requireStudent, getStudentQuizResultDetail);
router.get('/notifications', verifyToken, requireStudent, getStudentNotifications);
router.put('/notifications/read-all', verifyToken, requireStudent, markAllStudentNotificationsRead);
router.put('/notifications/:id/read', verifyToken, requireStudent, markStudentNotificationRead);
router.post('/execute', verifyToken, requireStudent, executeCode);
router.post('/submit-exercise', verifyToken, requireStudent, submitExercise);

module.exports = router;