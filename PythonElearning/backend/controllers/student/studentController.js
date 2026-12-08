const dashboard = require('./student.dashboard');
const course = require('./student.course');
const exercise = require('./student.exercise');
const quiz = require('./student.quiz');
const notification = require('./student.notification');

module.exports = {
  ...dashboard,
  ...course,
  ...exercise,
  ...quiz,
  ...notification,
};