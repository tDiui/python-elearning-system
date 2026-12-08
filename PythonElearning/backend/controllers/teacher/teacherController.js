const dashboard = require('./teacher.dashboard');
const course = require('./teacher.course');
const exercise = require('./teacher.exercise');
const quiz = require('./teacher.quiz');
const enrollment = require('./teacher.enrollment');

module.exports = {
  ...dashboard,
  ...course,
  ...exercise,
  ...quiz,
  ...enrollment,
};