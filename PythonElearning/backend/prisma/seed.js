require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcrypt');

const prisma = new PrismaClient();

async function clearExistingDemoContent() {
  await prisma.notifications.deleteMany({});
  await prisma.learningPathItems.deleteMany({});
  await prisma.learningPaths.deleteMany({});
  await prisma.aIGenerations.deleteMany({});
  await prisma.learningContexts.deleteMany({});
  await prisma.learningProfiles.deleteMany({});
  await prisma.submissions.deleteMany({});
  await prisma.testAttempts.deleteMany({});
  await prisma.answers.deleteMany({});
  await prisma.testQuestions.deleteMany({});
  await prisma.questionBankQuestions.deleteMany({});
  await prisma.learningActivities.deleteMany({});
  await prisma.studentLearningStats.deleteMany({});
  await prisma.studentTopicProgress.deleteMany({});
  await prisma.lessonTopics.deleteMany({});
  await prisma.exercises.deleteMany({});
  await prisma.lessons.deleteMany({});
  await prisma.knowledgeTopics.deleteMany({});
  await prisma.chapters.deleteMany({});
  await prisma.enrollments.deleteMany({});
  await prisma.courses.deleteMany({});
  await prisma.categories.deleteMany({});
}

async function main() {
  const shouldReset = process.argv.includes('--reset');
  console.log('Bắt đầu khởi tạo dữ liệu mẫu chuẩn cho hệ thống PyLearn AI...');

  const [clock] = await prisma.$queryRaw`SELECT SYSDATETIME() AS dbNow, SYSUTCDATETIME() AS utcNow`;
  const dbNow = new Date(clock.dbNow);
  const utcNow = new Date(clock.utcNow);
  const dbDaysAgo = (days, hourOffset = 0) =>
    new Date(dbNow.getTime() - days * 86400000 + hourOffset * 3600000);
  const utcDaysAgo = (days, minutesOffset = 0) =>
    new Date(utcNow.getTime() - days * 86400000 + minutesOffset * 60000);

  // 1. Chuẩn hóa đúng 3 Roles duy nhất: Admin, Teacher, Student
  const roleNames = ['Admin', 'Teacher', 'Student'];
  const roles = {};
  for (const name of roleNames) {
    let r = await prisma.roles.findUnique({ where: { RoleName: name } });
    if (!r) r = await prisma.roles.create({ data: { RoleName: name } });
    roles[name] = r;
  }

  // Gộp mọi tài khoản đang trỏ vào role tiếng Việt dư ('Sinh viên', 'Giảng viên') về đúng Student / Teacher rồi xóa role thừa
  const extraStudentRoles = await prisma.roles.findMany({ where: { RoleName: { in: ['Sinh viên', 'Học viên'] } } });
  if (extraStudentRoles.length > 0) {
    const extraIds = extraStudentRoles.map((r) => r.RoleID);
    await prisma.users.updateMany({ where: { RoleID: { in: extraIds } }, data: { RoleID: roles['Student'].RoleID } });
    await prisma.roles.deleteMany({ where: { RoleID: { in: extraIds } } });
  }
  const extraTeacherRoles = await prisma.roles.findMany({ where: { RoleName: { in: ['Giảng viên', 'Instructor'] } } });
  if (extraTeacherRoles.length > 0) {
    const extraIds = extraTeacherRoles.map((r) => r.RoleID);
    await prisma.users.updateMany({ where: { RoleID: { in: extraIds } }, data: { RoleID: roles['Teacher'].RoleID } });
    await prisma.roles.deleteMany({ where: { RoleID: { in: extraIds } } });
  }

  // 2. Tài khoản mẫu (Mật khẩu chung: 123456) — hỗ trợ cả bộ @gmail.com và @tdmu.edu.vn
  const passwordHash = await bcrypt.hash('123456', 10);
  const usersInput = [
    { FullName: 'Quản trị viên', Email: 'admin@gmail.com', RoleID: roles['Admin'].RoleID, StudentID: 'ADMIN01' },
    { FullName: 'Quản trị hệ thống', Email: 'admin@pylearn.edu.vn', RoleID: roles['Admin'].RoleID, StudentID: 'ADMIN001' },
    { FullName: 'ThS. Trần Hữu Duật', Email: 'duatth@tdmu.edu.vn', RoleID: roles['Teacher'].RoleID, StudentID: 'GV001' },
    { FullName: 'ThS. Nguyễn Văn Giảng', Email: 'giangvien@gmail.com', RoleID: roles['Teacher'].RoleID, StudentID: 'GV01' },
    { FullName: 'ThS. Nguyễn Minh Khôi', Email: 'gv.python@tdmu.edu.vn', RoleID: roles['Teacher'].RoleID, StudentID: 'GV002' },
    { FullName: 'Lê Huỳnh Quốc Thái', Email: 'thai@student.tdmu.edu.vn', RoleID: roles['Student'].RoleID, StudentID: '2224802010031' },
    { FullName: 'Phạm Minh Tuấn', Email: 'hocvien@gmail.com', RoleID: roles['Student'].RoleID, StudentID: '2224802010088' },
    { FullName: 'Nguyễn Hoàng An', Email: 'an.nguyen@student.tdmu.edu.vn', RoleID: roles['Student'].RoleID, StudentID: '2224802010045' },
    { FullName: 'Trần Mỹ Linh', Email: 'linh.tran@student.tdmu.edu.vn', RoleID: roles['Student'].RoleID, StudentID: '2224802010052' },
    { FullName: 'Võ Quốc Huy', Email: 'huy.vo@student.tdmu.edu.vn', RoleID: roles['Student'].RoleID, StudentID: '2224802010064' },
    { FullName: 'Đặng Ngọc Mai', Email: 'mai.dang@student.tdmu.edu.vn', RoleID: roles['Student'].RoleID, StudentID: '2224802010079' },
  ];

  const users = {};
  for (const u of usersInput) {
    let existing = await prisma.users.findUnique({ where: { Email: u.Email } });
    if (!existing) {
      existing = await prisma.users.create({
        data: {
          FullName: u.FullName,
          Email: u.Email,
          PasswordHash: passwordHash,
          RoleID: u.RoleID,
          StudentID: u.StudentID,
          AuthProvider: 'Local',
          IsActive: true,
        },
      });
    } else if (!existing.StudentID || shouldReset) {
      existing = await prisma.users.update({
        where: { UserID: existing.UserID },
        data: {
          FullName: existing.FullName || u.FullName,
          StudentID: existing.StudentID || u.StudentID,
          IsActive: true,
        },
      });
    }
    users[u.Email] = existing;
  }

  const existingCourses = await prisma.courses.count();
  if (existingCourses > 0 && !shouldReset) {
    console.log(`CSDL đã có sẵn ${existingCourses} khóa học. Dùng "node prisma/seed.js --reset" để làm mới toàn bộ dữ liệu mẫu.`);
    return;
  }
  if (shouldReset) {
    console.log('Đang làm mới dữ liệu khóa học & hoạt động mẫu (--reset)...');
    await clearExistingDemoContent();
  }

  const teacherDuat = users['duatth@tdmu.edu.vn'];
  const teacherGv = users['giangvien@gmail.com'];
  const teacherKhoi = users['gv.python@tdmu.edu.vn'];
  const sThai = users['thai@student.tdmu.edu.vn'];
  const sTuan = users['hocvien@gmail.com'];
  const sAn = users['an.nguyen@student.tdmu.edu.vn'];
  const sLinh = users['linh.tran@student.tdmu.edu.vn'];
  const sHuy = users['huy.vo@student.tdmu.edu.vn'];
  const sMai = users['mai.dang@student.tdmu.edu.vn'];

  // 3. Categories
  const catBasic = await prisma.categories.create({
    data: { CategoryName: 'Python Cơ bản', Description: 'Cú pháp nền tảng, biến, cấu trúc rẽ nhánh, vòng lặp và hàm trong Python 3.' },
  });
  const catDsa = await prisma.categories.create({
    data: { CategoryName: 'Cấu trúc dữ liệu & Giải thuật', Description: 'List, Tuple, Dictionary, Set, đệ quy và các thuật toán sắp xếp, tìm kiếm.' },
  });
  const catOop = await prisma.categories.create({
    data: { CategoryName: 'Lập trình Hướng đối tượng', Description: 'Thiết kế lớp (Class), đối tượng, kế thừa, đa hình và đóng gói trong Python.' },
  });
  const catData = await prisma.categories.create({
    data: { CategoryName: 'Xử lý & Phân tích Dữ liệu', Description: 'Đọc ghi CSV, JSON, xử lý chuỗi và phân tích dữ liệu thực tế bằng Python.' },
  });

  // 4. Courses (5 khóa học cho cả 3 Giảng viên)
  const course1 = await prisma.courses.create({
    data: {
      InstructorID: teacherDuat.UserID,
      CategoryID: catBasic.CategoryID,
      Title: 'Lập trình Python cơ bản',
      Description: 'Khóa học nền tảng giúp sinh viên nắm chắc biến, kiểu dữ liệu, cấu trúc điều khiển if-else, vòng lặp for/while và kỹ năng viết hàm giải quyết bài toán.',
      Status: 'Published',
      CreatedAt: dbDaysAgo(25),
    },
  });

  const course2 = await prisma.courses.create({
    data: {
      InstructorID: teacherDuat.UserID,
      CategoryID: catDsa.CategoryID,
      Title: 'Cấu trúc dữ liệu và Giải thuật với Python',
      Description: 'Làm chủ List, Dictionary, Set, kỹ thuật hai con trỏ, đệ quy và các thuật toán tìm kiếm, sắp xếp tối ưu bằng Python.',
      Status: 'Published',
      CreatedAt: dbDaysAgo(20),
    },
  });

  const course3 = await prisma.courses.create({
    data: {
      InstructorID: teacherGv.UserID,
      CategoryID: catOop.CategoryID,
      Title: 'Lập trình Hướng đối tượng (OOP) với Python',
      Description: 'Xây dựng phần mềm có cấu trúc rõ ràng với Class, Object, Encapsulation, Inheritance, Polymorphism và các phương thức dunder trong Python.',
      Status: 'Published',
      CreatedAt: dbDaysAgo(22),
    },
  });

  const course4 = await prisma.courses.create({
    data: {
      InstructorID: teacherGv.UserID,
      CategoryID: catData.CategoryID,
      Title: 'Phân tích Dữ liệu Python thực chiến',
      Description: 'Thực hành xử lý bảng dữ liệu CSV, cấu trúc JSON, thống kê mô tả và chuẩn hóa dữ liệu đầu vào bằng thư viện chuẩn Python.',
      Status: 'Published',
      CreatedAt: dbDaysAgo(16),
    },
  });

  const course5 = await prisma.courses.create({
    data: {
      InstructorID: teacherKhoi.UserID,
      CategoryID: catData.CategoryID,
      Title: 'Xử lý Chuỗi, Tập tin và Ngoại lệ trong Python',
      Description: 'Kỹ thuật chuẩn hóa văn bản, làm việc với định dạng JSON/CSV và kiểm soát lỗi try-except an toàn.',
      Status: 'Published',
      CreatedAt: dbDaysAgo(14),
    },
  });

  // =========================================================================
  // COURSE 1 (ThS. Trần Hữu Duật): Topics, Chapters, Lessons, Exercises, Quiz
  // =========================================================================
  const c1Ch1 = await prisma.chapters.create({ data: { CourseID: course1.CourseID, Title: 'Chương 1: Làm quen với Python', OrderIndex: 1 } });
  const c1Ch2 = await prisma.chapters.create({ data: { CourseID: course1.CourseID, Title: 'Chương 2: Cấu trúc điều khiển', OrderIndex: 2 } });
  const c1Ch3 = await prisma.chapters.create({ data: { CourseID: course1.CourseID, Title: 'Chương 3: Hàm và Module trong Python', OrderIndex: 3 } });

  const topicVar = await prisma.knowledgeTopics.create({
    data: { CourseID: course1.CourseID, TopicName: 'Chương 1: Làm quen với Python', Description: 'Khai báo biến, kiểu int, float, str, bool và nhập xuất chuẩn.' },
  });
  const topicLoop = await prisma.knowledgeTopics.create({
    data: { CourseID: course1.CourseID, TopicName: 'Chương 2: Cấu trúc điều khiển', Description: 'Rẽ nhánh if-elif-else, vòng lặp for/while, break và continue.' },
  });
  const topicFunc = await prisma.knowledgeTopics.create({
    data: { CourseID: course1.CourseID, TopicName: 'Chương 3: Hàm và Module trong Python', Description: 'Định nghĩa hàm bằng def, tham số mặc định, phạm vi biến và return.' },
  });

  const l1 = await prisma.lessons.create({
    data: {
      ChapterID: c1Ch1.ChapterID,
      Title: 'Bài 1: Biến, kiểu dữ liệu và nhập xuất cơ bản',
      OrderIndex: 1,
      Difficulty: 'Beginner',
      DurationMinutes: 25,
      HasArticle: true,
      Objectives: JSON.stringify([
        'Hiểu quy tắc đặt tên biến và cơ chế định kiểu động (dynamic typing) trong Python.',
        'Phân biệt 4 kiểu dữ liệu nguyên thủy: int, float, str, bool.',
        'Sử dụng thành thạo input(), print() và ép kiểu số học.',
      ]),
      ArticleContent: '<h2>1. Biến và Kiểu dữ liệu trong Python</h2><p>Trong Python, biến được tạo ngay khi bạn gán giá trị lần đầu mà không cần khai báo kiểu trước. Bạn có thể kiểm tra kiểu bằng hàm <strong>type()</strong>.</p><ul><li><strong>int</strong>: Số nguyên (ví dụ: 10, -25)</li><li><strong>float</strong>: Số thực dấu phẩy động (ví dụ: 3.14)</li><li><strong>str</strong>: Chuỗi ký tự đặt trong dấu nháy đơn hoặc nháy kép</li><li><strong>bool</strong>: Giá trị logic True hoặc False</li></ul><h2>2. Nhập xuất chuẩn</h2><p>Hàm <strong>input()</strong> luôn trả về chuỗi ký tự, vì vậy cần kết hợp <strong>int()</strong> hoặc <strong>float()</strong> khi đọc dữ liệu tính toán.</p>',
      CodeExample: 'ho_ten = input("Nhập họ tên: ")\ntuoi = int(input("Nhập tuổi: "))\ndiem_tb = float(input("Nhập điểm TB: "))\nprint(f"Sinh viên {ho_ten} ({tuoi} tuổi) - Điểm TB: {diem_tb:.2f}")',
      Status: 'Published',
    },
  });

  const l2 = await prisma.lessons.create({
    data: {
      ChapterID: c1Ch2.ChapterID,
      Title: 'Bài 2: Cấu trúc rẽ nhánh if - elif - else',
      OrderIndex: 1,
      Difficulty: 'Beginner',
      DurationMinutes: 30,
      HasArticle: true,
      Objectives: JSON.stringify([
        'Viết đúng cú pháp if - elif - else và quy tắc thụt lề 4 khoảng trắng.',
        'Kết hợp các toán tử so sánh (==, !=, >=, <=) và toán tử logic (and, or, not).',
        'Áp dụng giải bài toán phân loại học lực và kiểm tra điều kiện hợp lệ.',
      ]),
      ArticleContent: '<h2>Cấu trúc rẽ nhánh có điều kiện</h2><p>Python sử dụng <strong>thụt đầu dòng (indentation)</strong> để phân tách khối lệnh thay cho cặp ngoặc nhọn. Các nhánh điều kiện được kiểm tra tuần tự từ trên xuống dưới.</p><ul><li>Dùng <strong>if</strong> cho điều kiện đầu tiên.</li><li>Dùng <strong>elif</strong> khi cần kiểm tra thêm các trường hợp loại trừ nhau.</li><li>Dùng <strong>else</strong> cho trường hợp mặc định còn lại.</li></ul>',
      CodeExample: 'diem = float(input())\nif diem >= 8.5:\n    print("Giỏi")\nelif diem >= 7.0:\n    print("Khá")\nelif diem >= 5.0:\n    print("Trung bình")\nelse:\n    print("Yếu")',
      Status: 'Published',
    },
  });

  const l3 = await prisma.lessons.create({
    data: {
      ChapterID: c1Ch2.ChapterID,
      Title: 'Bài 3: Vòng lặp for, while và kiểm soát luồng',
      OrderIndex: 2,
      Difficulty: 'Beginner',
      DurationMinutes: 35,
      HasArticle: true,
      Objectives: JSON.stringify([
        'Sử dụng vòng lặp for kết hợp hàm range(start, stop, step).',
        'Áp dụng vòng lặp while khi lặp theo điều kiện dừng động.',
        'Phân biệt chính xác tác dụng của câu lệnh break và continue.',
      ]),
      ArticleContent: '<h2>1. Vòng lặp for và range()</h2><p>Hàm <strong>range(a, b)</strong> sinh dãy số nguyên từ <strong>a</strong> đến <strong>b - 1</strong>. Đây là công cụ phổ biến nhất để duyệt dãy số hoặc tính tổng tích lũy.</p><h2>2. Vòng lặp while</h2><p>Vòng lặp <strong>while</strong> tiếp tục chạy chừng nào điều kiện còn nhận giá trị True. Cần đảm bảo biến điều kiện thay đổi sau mỗi bước lặp để tránh lặp vô hạn.</p>',
      CodeExample: 'n = int(input())\ntong_chan = 0\nfor x in range(2, n + 1, 2):\n    tong_chan += x\nprint(tong_chan)',
      Status: 'Published',
    },
  });

  const l4 = await prisma.lessons.create({
    data: {
      ChapterID: c1Ch3.ChapterID,
      Title: 'Bài 4: Định nghĩa hàm, tham số và giá trị trả về',
      OrderIndex: 1,
      Difficulty: 'Intermediate',
      DurationMinutes: 40,
      HasArticle: true,
      Objectives: JSON.stringify([
        'Tách bài toán lớn thành các hàm con rõ ràng bằng từ khóa def.',
        'Sử dụng tham số vị trí, tham số mặc định và trả kết quả bằng return.',
        'Hiểu sự khác biệt giữa biến cục bộ (local) và biến toàn cục (global).',
      ]),
      ArticleContent: '<h2>Tổ chức chương trình với Hàm (Function)</h2><p>Hàm giúp tái sử dụng mã nguồn, giảm trùng lặp và giúp kiểm thử từng phần độc lập. Một hàm có thể trả về một hoặc nhiều giá trị dưới dạng tuple qua từ khóa <strong>return</strong>.</p>',
      CodeExample: 'import math\n\ndef la_so_nguyen_to(n):\n    if n < 2:\n        return False\n    for i in range(2, int(math.isqrt(n)) + 1):\n        if n % i == 0:\n            return False\n    return True\n\nprint("YES" if la_so_nguyen_to(29) else "NO")',
      Status: 'Published',
    },
  });

  await prisma.lessons.create({
    data: {
      ChapterID: c1Ch3.ChapterID,
      Title: 'Bài 5: Hàm đệ quy và Lambda cơ bản (Bản nháp)',
      OrderIndex: 2,
      Difficulty: 'Intermediate',
      DurationMinutes: 30,
      HasArticle: true,
      Objectives: JSON.stringify(['Hiểu điều kiện dừng của hàm đệ quy.', 'Viết biểu thức hàm ẩn danh lambda với map/filter.']),
      ArticleContent: '<h2>Giới thiệu Đệ quy & Lambda</h2><p>Bài học đang được giảng viên hoàn thiện ví dụ minh họa.</p>',
      CodeExample: 'giai_thua = lambda n: 1 if n <= 1 else n * giai_thua(n - 1)\nprint(giai_thua(5))',
      Status: 'Draft',
    },
  });

  await prisma.lessonTopics.createMany({
    data: [
      { LessonID: l1.LessonID, TopicID: topicVar.TopicID },
      { LessonID: l2.LessonID, TopicID: topicLoop.TopicID },
      { LessonID: l3.LessonID, TopicID: topicLoop.TopicID },
      { LessonID: l4.LessonID, TopicID: topicFunc.TopicID },
    ],
  });

  // Course 1 Coding Exercises (100% runnable in Python Sandbox Option A)
  const c1Ex1 = await prisma.exercises.create({
    data: {
      LessonID: l3.LessonID,
      TopicID: topicLoop.TopicID,
      Title: 'Tính tổng các số chẵn từ 1 đến N',
      Type: 'Practice',
      TimeLimitMinutes: 20,
      DifficultyLevel: 1,
      MaxScore: 10.00,
      Content: 'Viết chương trình đọc số nguyên dương N từ bàn phím và in ra tổng tất cả các số nguyên dương chẵn không vượt quá N.',
      StarterCode: 'n = int(input())\ntong = 0\nfor i in range(2, n + 1, 2):\n    tong += i\nprint(tong)\n',
      Hints: JSON.stringify([
        'Dùng hàm range(2, n + 1, 2) để duyệt trực tiếp qua các số chẵn.',
        'Khởi tạo biến tổng bằng 0 trước vòng lặp và in kết quả sau khi kết thúc vòng lặp.',
      ]),
      TestCases: JSON.stringify([
        { input: '10', expected: '30', hidden: false },
        { input: '5', expected: '6', hidden: false },
        { input: '100', expected: '2550', hidden: true },
      ]),
      QuizConfig: JSON.stringify({ subtype: 'code', questions: [] }),
      Status: 'Published',
    },
  });

  const c1Ex2 = await prisma.exercises.create({
    data: {
      LessonID: l4.LessonID,
      TopicID: topicFunc.TopicID,
      Title: 'Kiểm tra số nguyên tố bằng hàm',
      Type: 'Practice',
      TimeLimitMinutes: 25,
      DifficultyLevel: 2,
      MaxScore: 10.00,
      Content: 'Viết hàm is_prime(n) kiểm tra số nguyên n. Đọc n từ bàn phím, in ra YES nếu n là số nguyên tố, ngược lại in ra NO.',
      StarterCode: 'import math\n\ndef is_prime(n):\n    if n < 2:\n        return False\n    for i in range(2, int(math.isqrt(n)) + 1):\n        if n % i == 0:\n            return False\n    return True\n\nn = int(input())\nprint("YES" if is_prime(n) else "NO")\n',
      Hints: JSON.stringify([
        'Các số nhỏ hơn 2 không phải là số nguyên tố.',
        'Chỉ cần kiểm tra ước từ 2 đến căn bậc hai nguyên math.isqrt(n).',
      ]),
      TestCases: JSON.stringify([
        { input: '7', expected: 'YES', hidden: false },
        { input: '9', expected: 'NO', hidden: false },
        { input: '97', expected: 'YES', hidden: true },
      ]),
      QuizConfig: JSON.stringify({ subtype: 'code', questions: [] }),
      Status: 'Published',
    },
  });

  // Course 1 Quiz 1: Auto-graded (4 question types: MCQ + TrueFalse + FillIn + Code!)
  const c1QuizAuto = await prisma.exercises.create({
    data: {
      LessonID: l1.LessonID,
      TopicID: topicVar.TopicID,
      Title: 'Quiz 1: Kiểm tra Biến, Kiểu dữ liệu & Nhập xuất',
      Type: 'Quiz',
      TimeLimitMinutes: 15,
      DifficultyLevel: 1,
      MaxScore: 10.00,
      Content: 'Bài kiểm tra tự động chấm gồm trắc nghiệm, đúng/sai, điền từ khóa và viết đoạn mã ngắn.',
      Status: 'Published',
      QuizConfig: JSON.stringify({
        questionCount: 4,
        passScore: 70,
        maxAttempts: 5,
        openAt: null,
        closeAt: null,
        gradingMode: 'auto',
        tags: ['python-co-ban', 'chuong-1'],
        questions: [
          {
            id: 'c1q1',
            type: 'multipleChoice',
            text: 'Trong Python 3, hàm input() luôn trả về dữ liệu thuộc kiểu nào?',
            points: 3,
            explanation: 'Mọi giá trị nhập từ bàn phím qua input() đều có kiểu chuỗi (str).',
            options: [
              { id: 'o1', text: 'str', isCorrect: true },
              { id: 'o2', text: 'int', isCorrect: false },
              { id: 'o3', text: 'float', isCorrect: false },
              { id: 'o4', text: 'bool', isCorrect: false },
            ],
          },
          {
            id: 'c1q2',
            type: 'trueFalse',
            text: 'Tên biến trong Python có phân biệt chữ hoa và chữ thường (ví dụ age khác Age).',
            points: 2,
            explanation: 'Python là ngôn ngữ case-sensitive nên age và Age là hai biến độc lập.',
            correctAnswer: true,
          },
          {
            id: 'c1q3',
            type: 'fillIn',
            text: 'Toán tử chia lấy phần nguyên trong Python là ký hiệu nào?',
            points: 2,
            explanation: 'Toán tử // trả về thương nguyên của phép chia (ví dụ 7 // 2 = 3).',
            correctAnswer: '//',
          },
          {
            id: 'c1q4',
            type: 'code',
            text: 'Đọc một số nguyên n từ bàn phím và in ra bình phương của n.',
            points: 3,
            starterCode: 'n = int(input())\nprint(n * n)\n',
            testCases: [
              { input: '6', expected: '36', hidden: false },
              { input: '-4', expected: '16', hidden: true },
            ],
          },
        ],
      }),
    },
  });

  // Course 1 Quiz 2: Mixed MCQ + Essay (for UC2.5 Essay Grading!)
  const c1QuizEssay = await prisma.exercises.create({
    data: {
      LessonID: l3.LessonID,
      TopicID: topicLoop.TopicID,
      Title: 'Quiz 2: Kiểm tra Cấu trúc điều khiển & Tự luận Vòng lặp',
      Type: 'Quiz',
      TimeLimitMinutes: 20,
      DifficultyLevel: 2,
      MaxScore: 10.00,
      Content: 'Đánh giá khả năng đọc hiểu vòng lặp và giải thích tự luận sự khác biệt giữa for và while.',
      Status: 'Published',
      QuizConfig: JSON.stringify({
        questionCount: 2,
        passScore: 60,
        maxAttempts: 5,
        openAt: null,
        closeAt: null,
        gradingMode: 'auto',
        tags: ['vong-lap', 'tu-luan'],
        questions: [
          {
            id: 'c1eq1',
            type: 'multipleChoice',
            text: 'Vòng lặp for i in range(1, 5): sẽ duyệt qua các giá trị nào của i?',
            points: 4,
            explanation: 'range(1, 5) sinh các giá trị 1, 2, 3, 4 (dừng trước cận trên 5).',
            options: [
              { id: 'a', text: '1, 2, 3, 4', isCorrect: true },
              { id: 'b', text: '1, 2, 3, 4, 5', isCorrect: false },
              { id: 'c', text: '0, 1, 2, 3, 4', isCorrect: false },
              { id: 'd', text: '0, 1, 2, 3, 4, 5', isCorrect: false },
            ],
          },
          {
            id: 'c1eq2',
            type: 'essay',
            text: 'Trình bày sự khác nhau giữa câu lệnh break và continue trong vòng lặp Python, kèm ví dụ ngắn.',
            points: 6,
            explanation: 'break kết thúc ngay toàn bộ vòng lặp; continue chỉ bỏ qua phần còn lại của lượt lặp hiện tại.',
          },
        ],
      }),
    },
  });

  // Course 1 Question Bank (100% compatible with QuizTab & teacher.exercise.js)
  await prisma.questionBankQuestions.createMany({
    data: [
      {
        CourseID: course1.CourseID,
        QuestionType: 'multipleChoice',
        Content: 'Kết quả của biểu thức 17 // 5 trong Python là bao nhiêu?',
        Points: 2.00,
        Explanation: 'Toán tử // lấy thương nguyên nên 17 // 5 = 3.',
        OptionsJSON: JSON.stringify({
          options: [
            { id: '1', text: '3', isCorrect: true },
            { id: '2', text: '3.4', isCorrect: false },
            { id: '3', text: '2', isCorrect: false },
            { id: '4', text: '4', isCorrect: false },
          ],
        }),
      },
      {
        CourseID: course1.CourseID,
        QuestionType: 'multipleChoice',
        Content: 'Từ khóa nào được sử dụng để khai báo một hàm trong Python?',
        Points: 2.00,
        Explanation: 'Python dùng từ khóa def theo sau là tên hàm và danh sách tham số.',
        OptionsJSON: JSON.stringify({
          options: [
            { id: '1', text: 'function', isCorrect: false },
            { id: '2', text: 'def', isCorrect: true },
            { id: '3', text: 'fun', isCorrect: false },
            { id: '4', text: 'lambda', isCorrect: false },
          ],
        }),
      },
      {
        CourseID: course1.CourseID,
        QuestionType: 'trueFalse',
        Content: 'Hàm không có câu lệnh return trong Python sẽ mặc định trả về giá trị None.',
        Points: 2.00,
        Explanation: 'Mọi hàm Python không ghi return tường minh đều trả về None.',
        OptionsJSON: JSON.stringify({ options: [], correctAnswer: true }),
      },
      {
        CourseID: course1.CourseID,
        QuestionType: 'essay',
        Content: 'Giải thích vì sao cần cập nhật biến điều kiện bên trong thân vòng lặp while.',
        Points: 4.00,
        Explanation: 'Nếu biến điều kiện không bao giờ đổi sang trạng thái dừng, vòng lặp sẽ chạy vô hạn.',
        OptionsJSON: JSON.stringify({ options: [] }),
      },
    ],
  });

  // =========================================================================
  // COURSE 2 (ThS. Trần Hữu Duật): Cấu trúc dữ liệu & Giải thuật với Python
  // =========================================================================
  const c2Ch1 = await prisma.chapters.create({ data: { CourseID: course2.CourseID, Title: 'Chương 1: List, Tuple và Dictionary', OrderIndex: 1 } });
  const c2Ch2 = await prisma.chapters.create({ data: { CourseID: course2.CourseID, Title: 'Chương 2: Thuật toán Tìm kiếm & Sắp xếp', OrderIndex: 2 } });
  const topicList = await prisma.knowledgeTopics.create({
    data: { CourseID: course2.CourseID, TopicName: 'Chương 1: List, Tuple và Dictionary', Description: 'Cấu trúc danh sách, ánh xạ khóa-giá trị và List Comprehension.' },
  });
  const topicSearch = await prisma.knowledgeTopics.create({
    data: { CourseID: course2.CourseID, TopicName: 'Chương 2: Thuật toán Tìm kiếm & Sắp xếp', Description: 'Binary Search, Quick Sort, Merge Sort và độ phức tạp thuật toán.' },
  });
  const c2L1 = await prisma.lessons.create({
    data: {
      ChapterID: c2Ch1.ChapterID,
      Title: 'Bài 1: Thao tác với List và List Comprehension',
      OrderIndex: 1,
      Difficulty: 'Intermediate',
      DurationMinutes: 35,
      HasArticle: true,
      Objectives: JSON.stringify([
        'Thực hiện cắt lát (slicing), thêm/xóa phần tử và sắp xếp trên List.',
        'Viết biểu thức List Comprehension ngắn gọn và hiệu quả.',
      ]),
      ArticleContent: '<h2>Cấu trúc danh sách List</h2><p><strong>List</strong> là dãy có thứ tự và có thể thay đổi phần tử (mutable). Cú pháp <strong>List Comprehension</strong> giúp biến đổi và lọc dữ liệu chỉ trong một dòng.</p>',
      CodeExample: 'nums = [1, 2, 3, 4, 5, 6]\nbinh_phuong_chan = [x * x for x in nums if x % 2 == 0]\nprint(binh_phuong_chan)',
      Status: 'Published',
    },
  });
  const c2L2 = await prisma.lessons.create({
    data: {
      ChapterID: c2Ch2.ChapterID,
      Title: 'Bài 2: Tìm kiếm nhị phân (Binary Search)',
      OrderIndex: 1,
      Difficulty: 'Intermediate',
      DurationMinutes: 40,
      HasArticle: true,
      Objectives: JSON.stringify(['Hiểu điều kiện mảng đã sắp xếp của Binary Search.', 'Đánh giá độ phức tạp O(log n).']),
      ArticleContent: '<h2>Tìm kiếm nhị phân</h2><p>Chia đôi khoảng tìm kiếm ở mỗi bước giúp giảm độ phức tạp từ <strong>O(n)</strong> xuống <strong>O(log n)</strong>.</p>',
      CodeExample: 'def binary_search(arr, target):\n    left, right = 0, len(arr) - 1\n    while left <= right:\n        mid = (left + right) // 2\n        if arr[mid] == target:\n            return mid\n        if arr[mid] < target:\n            left = mid + 1\n        else:\n            right = mid - 1\n    return -1',
      Status: 'Published',
    },
  });
  await prisma.lessonTopics.createMany({
    data: [
      { LessonID: c2L1.LessonID, TopicID: topicList.TopicID },
      { LessonID: c2L2.LessonID, TopicID: topicSearch.TopicID },
    ],
  });
  const c2Ex1 = await prisma.exercises.create({
    data: {
      LessonID: c2L1.LessonID,
      TopicID: topicList.TopicID,
      Title: 'Tìm giá trị lớn thứ hai trong danh sách',
      Type: 'Practice',
      TimeLimitMinutes: 20,
      DifficultyLevel: 2,
      MaxScore: 10.00,
      Content: 'Nhập một dòng gồm các số nguyên cách nhau bởi khoảng trắng (có ít nhất 2 giá trị khác nhau). In ra giá trị lớn thứ hai.',
      StarterCode: 'nums = sorted(set(map(int, input().split())))\nprint(nums[-2])\n',
      Hints: JSON.stringify(['Dùng set() để loại bỏ phần tử trùng nhau rồi dùng sorted().']),
      TestCases: JSON.stringify([
        { input: '4 1 9 9 7', expected: '7', hidden: false },
        { input: '10 20 30', expected: '20', hidden: true },
      ]),
      QuizConfig: JSON.stringify({ subtype: 'code', questions: [] }),
      Status: 'Published',
    },
  });
  const c2Quiz1 = await prisma.exercises.create({
    data: {
      LessonID: c2L1.LessonID,
      TopicID: topicList.TopicID,
      Title: 'Quiz 1: Kiểm tra List, Set & Dictionary',
      Type: 'Quiz',
      TimeLimitMinutes: 15,
      DifficultyLevel: 1,
      MaxScore: 10.00,
      Status: 'Published',
      QuizConfig: JSON.stringify({
        questionCount: 2,
        passScore: 70,
        maxAttempts: 5,
        gradingMode: 'auto',
        tags: ['list', 'dict'],
        questions: [
          {
            id: 'dsa1',
            type: 'multipleChoice',
            text: 'Độ phức tạp trung bình khi tra cứu khóa (key) trong Dictionary của Python là gì?',
            points: 5,
            options: [
              { id: '1', text: 'O(1)', isCorrect: true },
              { id: '2', text: 'O(n)', isCorrect: false },
              { id: '3', text: 'O(n log n)', isCorrect: false },
            ],
          },
          {
            id: 'dsa2',
            type: 'trueFalse',
            text: 'Cấu trúc Set trong Python tự động loại bỏ các phần tử trùng lặp.',
            points: 5,
            correctAnswer: true,
          },
        ],
      }),
    },
  });
  const c2Quiz2 = await prisma.exercises.create({
    data: {
      LessonID: c2L2.LessonID,
      TopicID: topicSearch.TopicID,
      Title: 'Quiz 2: Đánh giá độ phức tạp Tìm kiếm nhị phân',
      Type: 'Quiz',
      TimeLimitMinutes: 20,
      DifficultyLevel: 2,
      MaxScore: 10.00,
      Status: 'Published',
      QuizConfig: JSON.stringify({
        questionCount: 2,
        passScore: 60,
        maxAttempts: 5,
        gradingMode: 'auto',
        tags: ['binary-search'],
        questions: [
          {
            id: 'dsae1',
            type: 'multipleChoice',
            text: 'Điều kiện tiên quyết để áp dụng Tìm kiếm nhị phân trên danh sách là gì?',
            points: 5,
            options: [
              { id: '1', text: 'Danh sách đã được sắp xếp theo thứ tự', isCorrect: true },
              { id: '2', text: 'Danh sách chỉ chứa số dương', isCorrect: false },
            ],
          },
          {
            id: 'dsae2',
            type: 'fillIn',
            text: 'Với mảng 1024 phần tử đã sắp xếp, Tìm kiếm nhị phân cần tối đa bao nhiêu bước so sánh (xấp xỉ log2(1024))?',
            points: 5,
            correctAnswer: '10',
          },
        ],
      }),
    },
  });
  await prisma.questionBankQuestions.createMany({
    data: [
      {
        CourseID: course2.CourseID,
        QuestionType: 'multipleChoice',
        Content: 'Phương thức nào dùng để thêm một phần tử vào cuối List trong Python?',
        Points: 2.00,
        Explanation: 'append(x) thêm phần tử x vào cuối danh sách.',
        OptionsJSON: JSON.stringify({
          options: [
            { id: '1', text: 'append()', isCorrect: true },
            { id: '2', text: 'push()', isCorrect: false },
            { id: '3', text: 'add()', isCorrect: false },
          ],
        }),
      },
      {
        CourseID: course2.CourseID,
        QuestionType: 'trueFalse',
        Content: 'Tuple có thể dùng làm khóa (key) trong Dictionary nếu các phần tử bên trong đều bất biến.',
        Points: 2.00,
        Explanation: 'Tuple bất biến và hashable nên dùng làm key trong dict được.',
        OptionsJSON: JSON.stringify({ options: [], correctAnswer: true }),
      },
    ],
  });

  // =========================================================================
  // COURSE 3 (giangvien@gmail.com): Lập trình Hướng đối tượng (OOP) với Python
  // =========================================================================
  const c3Ch1 = await prisma.chapters.create({ data: { CourseID: course3.CourseID, Title: 'Chương 1: Lớp (Class) và Đối tượng (Object)', OrderIndex: 1 } });
  const c3Ch2 = await prisma.chapters.create({ data: { CourseID: course3.CourseID, Title: 'Chương 2: Kế thừa và Đa hình trong Python', OrderIndex: 2 } });
  const topicClass = await prisma.knowledgeTopics.create({
    data: { CourseID: course3.CourseID, TopicName: 'Chương 1: Lớp (Class) và Đối tượng (Object)', Description: 'Phương thức khởi tạo __init__, thuộc tính thể hiện và phương thức.' },
  });
  const topicInherit = await prisma.knowledgeTopics.create({
    data: { CourseID: course3.CourseID, TopicName: 'Chương 2: Kế thừa và Đa hình trong Python', Description: 'Kế thừa lớp cha với super(), ghi đè phương thức và đa hình.' },
  });

  const c3L1 = await prisma.lessons.create({
    data: {
      ChapterID: c3Ch1.ChapterID,
      Title: 'Bài 1: Khai báo Class, thuộc tính và phương thức __init__',
      OrderIndex: 1,
      Difficulty: 'Intermediate',
      DurationMinutes: 35,
      HasArticle: true,
      Objectives: JSON.stringify([
        'Khai báo lớp bằng từ khóa class và khởi tạo thuộc tính qua __init__.',
        'Hiểu vai trò của tham số self trong các phương thức đối tượng.',
      ]),
      ArticleContent: '<h2>Lớp và Đối tượng</h2><p>Lớp (<strong>Class</strong>) là bản thiết kế khuôn mẫu, còn đối tượng (<strong>Object</strong>) là thể hiện cụ thể được sinh ra từ lớp đó. Hàm <strong>__init__(self, ...)</strong> tự động chạy khi khởi tạo đối tượng mới.</p>',
      CodeExample: 'class HinhChuNhat:\n    def __init__(self, dai, rong):\n        self.dai = dai\n        self.rong = rong\n\n    def dien_tich(self):\n        return self.dai * self.rong\n\nh = HinhChuNhat(5, 3)\nprint(h.dien_tich())',
      Status: 'Published',
    },
  });

  const c3L2 = await prisma.lessons.create({
    data: {
      ChapterID: c3Ch2.ChapterID,
      Title: 'Bài 2: Kế thừa (Inheritance) và hàm super()',
      OrderIndex: 1,
      Difficulty: 'Intermediate',
      DurationMinutes: 40,
      HasArticle: true,
      Objectives: JSON.stringify([
        'Xây dựng lớp con kế thừa thuộc tính và phương thức từ lớp cha.',
        'Gọi constructor lớp cha bằng super().__init__() và ghi đè phương thức.',
      ]),
      ArticleContent: '<h2>Kế thừa trong OOP</h2><p>Kế thừa cho phép lớp con mở rộng hoặc tùy biến hành vi của lớp cha mà không phải viết lại mã nguồn chung.</p>',
      CodeExample: 'class NhanVien:\n    def __init__(self, ten, luong_cb):\n        self.ten = ten\n        self.luong_cb = luong_cb\n\nclass LapTrinhVien(NhanVien):\n    def __init__(self, ten, luong_cb, thuong):\n        super().__init__(ten, luong_cb)\n        self.thuong = thuong\n\n    def tong_thu_nhap(self):\n        return self.luong_cb + self.thuong',
      Status: 'Published',
    },
  });

  await prisma.lessonTopics.createMany({
    data: [
      { LessonID: c3L1.LessonID, TopicID: topicClass.TopicID },
      { LessonID: c3L2.LessonID, TopicID: topicInherit.TopicID },
    ],
  });

  const c3Ex1 = await prisma.exercises.create({
    data: {
      LessonID: c3L1.LessonID,
      TopicID: topicClass.TopicID,
      Title: 'Tính diện tích và chu vi bằng lớp HinhChuNhat',
      Type: 'Practice',
      TimeLimitMinutes: 20,
      DifficultyLevel: 1,
      MaxScore: 10.00,
      Content: 'Viết lớp HinhChuNhat nhận chiều dài a và chiều rộng b nguyên dương trên một dòng, in ra diện tích và chu vi cách nhau bởi một khoảng trắng.',
      StarterCode: 'class HinhChuNhat:\n    def __init__(self, a, b):\n        self.a = a\n        self.b = b\n    def dien_tich(self):\n        return self.a * self.b\n    def chu_vi(self):\n        return 2 * (self.a + self.b)\n\na, b = map(int, input().split())\nh = HinhChuNhat(a, b)\nprint(h.dien_tich(), h.chu_vi())\n',
      Hints: JSON.stringify(['Tạo hai phương thức dien_tich() trả về a * b và chu_vi() trả về 2 * (a + b).']),
      TestCases: JSON.stringify([
        { input: '5 3', expected: '15 16', hidden: false },
        { input: '10 4', expected: '40 28', hidden: true },
      ]),
      QuizConfig: JSON.stringify({ subtype: 'code', questions: [] }),
      Status: 'Published',
    },
  });

  const c3QuizAuto = await prisma.exercises.create({
    data: {
      LessonID: c3L1.LessonID,
      TopicID: topicClass.TopicID,
      Title: 'Quiz 1: Kiểm tra nền tảng Class & Object',
      Type: 'Quiz',
      TimeLimitMinutes: 15,
      DifficultyLevel: 1,
      MaxScore: 10.00,
      Status: 'Published',
      QuizConfig: JSON.stringify({
        questionCount: 2,
        passScore: 70,
        maxAttempts: 5,
        gradingMode: 'auto',
        tags: ['oop', 'class'],
        questions: [
          {
            id: 'oop1',
            type: 'multipleChoice',
            text: 'Phương thức nào tự động được gọi khi khởi tạo một đối tượng mới trong Python?',
            points: 5,
            options: [
              { id: '1', text: '__init__', isCorrect: true },
              { id: '2', text: '__main__', isCorrect: false },
              { id: '3', text: 'constructor', isCorrect: false },
            ],
          },
          {
            id: 'oop2',
            type: 'trueFalse',
            text: 'Tham số đầu tiên của phương thức thông thường trong lớp Python đại diện cho chính đối tượng đang gọi.',
            points: 5,
            correctAnswer: true,
          },
        ],
      }),
    },
  });

  const c3QuizEssay = await prisma.exercises.create({
    data: {
      LessonID: c3L2.LessonID,
      TopicID: topicInherit.TopicID,
      Title: 'Quiz 2: Kiểm tra Kế thừa & Tự luận Đa hình',
      Type: 'Quiz',
      TimeLimitMinutes: 20,
      DifficultyLevel: 2,
      MaxScore: 10.00,
      Status: 'Published',
      QuizConfig: JSON.stringify({
        questionCount: 2,
        passScore: 60,
        maxAttempts: 5,
        gradingMode: 'auto',
        tags: ['oop', 'inheritance'],
        questions: [
          {
            id: 'oope1',
            type: 'multipleChoice',
            text: 'Hàm nào dùng để gọi phương thức của lớp cha từ bên trong lớp con?',
            points: 4,
            options: [
              { id: 'a', text: 'super()', isCorrect: true },
              { id: 'b', text: 'parent()', isCorrect: false },
              { id: 'c', text: 'base()', isCorrect: false },
            ],
          },
          {
            id: 'oope2',
            type: 'essay',
            text: 'Giải thích ý nghĩa của tính Đa hình (Polymorphism) trong Python kèm ví dụ thực tế.',
            points: 6,
          },
        ],
      }),
    },
  });

  await prisma.questionBankQuestions.createMany({
    data: [
      {
        CourseID: course3.CourseID,
        QuestionType: 'multipleChoice',
        Content: 'Phương thức đặc biệt nào định nghĩa chuỗi hiển thị thân thiện khi gọi print(obj)?',
        Points: 2.00,
        Explanation: '__str__ trả về chuỗi mô tả đối tượng dành cho người dùng.',
        OptionsJSON: JSON.stringify({
          options: [
            { id: '1', text: '__str__', isCorrect: true },
            { id: '2', text: '__len__', isCorrect: false },
            { id: '3', text: '__del__', isCorrect: false },
          ],
        }),
      },
      {
        CourseID: course3.CourseID,
        QuestionType: 'trueFalse',
        Content: 'Một lớp trong Python có thể kế thừa từ nhiều lớp cha (đa kế thừa).',
        Points: 2.00,
        Explanation: 'Python hỗ trợ đa kế thừa và giải quyết thứ tự tìm phương thức theo MRO.',
        OptionsJSON: JSON.stringify({ options: [], correctAnswer: true }),
      },
    ],
  });

  // Course 4 (giangvien@gmail.com) & Course 5 (gv.python@tdmu.edu.vn) lessons + exercises
  const c4Ch1 = await prisma.chapters.create({ data: { CourseID: course4.CourseID, Title: 'Chương 1: Đọc và Tổng hợp Dữ liệu CSV/JSON', OrderIndex: 1 } });
  const topicCsv = await prisma.knowledgeTopics.create({
    data: { CourseID: course4.CourseID, TopicName: 'Chương 1: Đọc và Tổng hợp Dữ liệu CSV/JSON', Description: 'Phân tích dữ liệu dạng bảng với module csv và json.' },
  });
  const c4L1 = await prisma.lessons.create({
    data: {
      ChapterID: c4Ch1.ChapterID,
      Title: 'Bài 1: Xử lý dữ liệu bảng với thư viện csv & json',
      OrderIndex: 1,
      Difficulty: 'Intermediate',
      DurationMinutes: 30,
      HasArticle: true,
      Objectives: JSON.stringify(['Đọc dòng dữ liệu CSV bằng csv.reader.', 'Chuyển đổi đối tượng Python sang JSON bằng json.dumps và json.loads.']),
      ArticleContent: '<h2>Làm việc với CSV và JSON</h2><p>Hai định dạng <strong>CSV</strong> và <strong>JSON</strong> là chuẩn trao đổi dữ liệu phổ biến nhất trong các hệ thống phần mềm và phân tích dữ liệu.</p>',
      CodeExample: 'import csv, json\nrows = list(csv.reader(["An,8.5", "Binh,9.0"]))\nprint(json.dumps({name: float(score) for name, score in rows}))',
      Status: 'Published',
    },
  });
  await prisma.exercises.create({
    data: {
      LessonID: c4L1.LessonID,
      TopicID: topicCsv.TopicID,
      Title: 'Tính tổng giá trị từ dòng CSV',
      Type: 'Practice',
      TimeLimitMinutes: 15,
      DifficultyLevel: 1,
      MaxScore: 10.00,
      Content: 'Đọc một dòng gồm các số nguyên phân tách bởi dấu phẩy (CSV) và in ra tổng của chúng.',
      StarterCode: 'import csv\nrow = next(csv.reader([input().strip()]))\nprint(sum(int(x) for x in row))\n',
      Hints: JSON.stringify(['Dùng csv.reader hoặc split(",") rồi ép kiểu int().']),
      TestCases: JSON.stringify([
        { input: '10,20,35', expected: '65', hidden: false },
        { input: '5,15,25,55', expected: '100', hidden: true },
      ]),
      QuizConfig: JSON.stringify({ subtype: 'code', questions: [] }),
      Status: 'Published',
    },
  });

  const c5Ch1 = await prisma.chapters.create({ data: { CourseID: course5.CourseID, Title: 'Chương 1: Chuẩn hóa Chuỗi & Xử lý Ngoại lệ', OrderIndex: 1 } });
  await prisma.lessons.create({
    data: {
      ChapterID: c5Ch1.ChapterID,
      Title: 'Bài 1: Khối lệnh try - except - finally',
      OrderIndex: 1,
      Difficulty: 'Beginner',
      DurationMinutes: 25,
      HasArticle: true,
      Objectives: JSON.stringify(['Bắt ngoại lệ ValueError và ZeroDivisionError an toàn.']),
      ArticleContent: '<h2>Kiểm soát ngoại lệ</h2><p>Khối <strong>try - except</strong> giúp chương trình xử lý tình huống dữ liệu đầu vào bất thường mà không bị dừng đột ngột.</p>',
      CodeExample: 'try:\n    x = int(input())\n    print(100 // x)\nexcept ZeroDivisionError:\n    print("Không thể chia cho 0")',
      Status: 'Published',
    },
  });

  // =========================================================================
  // 5. ENROLLMENTS (trải đều nhiều ngày + có cả Active & Pending cho cả 2 GV)
  // =========================================================================
  await prisma.enrollments.createMany({
    data: [
      // Course 1 (duatth@tdmu.edu.vn): 5 Active + 1 Pending
      { UserID: sThai.UserID, CourseID: course1.CourseID, ProgressPercent: 75.00, Status: 'Active', EnrolledAt: dbDaysAgo(18) },
      { UserID: sTuan.UserID, CourseID: course1.CourseID, ProgressPercent: 50.00, Status: 'Active', EnrolledAt: dbDaysAgo(14) },
      { UserID: sAn.UserID, CourseID: course1.CourseID, ProgressPercent: 50.00, Status: 'Active', EnrolledAt: dbDaysAgo(10) },
      { UserID: sLinh.UserID, CourseID: course1.CourseID, ProgressPercent: 25.00, Status: 'Active', EnrolledAt: dbDaysAgo(5) },
      { UserID: sHuy.UserID, CourseID: course1.CourseID, ProgressPercent: 100.00, Status: 'Active', EnrolledAt: dbDaysAgo(20), CompletedAt: dbDaysAgo(1) },
      { UserID: sMai.UserID, CourseID: course1.CourseID, ProgressPercent: 0.00, Status: 'Pending', EnrolledAt: dbDaysAgo(0, -1) },
      // Course 2 (duatth@tdmu.edu.vn — default first alphabetical course!)
      { UserID: sThai.UserID, CourseID: course2.CourseID, ProgressPercent: 50.00, Status: 'Active', EnrolledAt: dbDaysAgo(12) },
      { UserID: sTuan.UserID, CourseID: course2.CourseID, ProgressPercent: 50.00, Status: 'Active', EnrolledAt: dbDaysAgo(9) },
      { UserID: sAn.UserID, CourseID: course2.CourseID, ProgressPercent: 100.00, Status: 'Active', EnrolledAt: dbDaysAgo(14), CompletedAt: dbDaysAgo(1) },
      { UserID: sLinh.UserID, CourseID: course2.CourseID, ProgressPercent: 0.00, Status: 'Pending', EnrolledAt: dbDaysAgo(0, -1) },
      // Course 3 (giangvien@gmail.com): 4 Active + 1 Pending
      { UserID: sTuan.UserID, CourseID: course3.CourseID, ProgressPercent: 50.00, Status: 'Active', EnrolledAt: dbDaysAgo(15) },
      { UserID: sThai.UserID, CourseID: course3.CourseID, ProgressPercent: 50.00, Status: 'Active', EnrolledAt: dbDaysAgo(11) },
      { UserID: sAn.UserID, CourseID: course3.CourseID, ProgressPercent: 50.00, Status: 'Active', EnrolledAt: dbDaysAgo(6) },
      { UserID: sHuy.UserID, CourseID: course3.CourseID, ProgressPercent: 100.00, Status: 'Active', EnrolledAt: dbDaysAgo(17), CompletedAt: dbDaysAgo(2) },
      { UserID: sLinh.UserID, CourseID: course3.CourseID, ProgressPercent: 0.00, Status: 'Pending', EnrolledAt: dbDaysAgo(0, -2) },
      // Course 4 (giangvien@gmail.com)
      { UserID: sTuan.UserID, CourseID: course4.CourseID, ProgressPercent: 100.00, Status: 'Active', EnrolledAt: dbDaysAgo(8), CompletedAt: dbDaysAgo(1) },
    ],
  });

  // =========================================================================
  // 6. TEST QUESTIONS, ANSWERS, ATTEMPTS & SUBMISSIONS (đủ 5 mức điểm + tự luận chờ chấm)
  // =========================================================================
  // Questions for Course 1 Essay Quiz (c1QuizEssay)
  const c1Eq1 = await prisma.testQuestions.create({
    data: {
      ExerciseID: c1QuizEssay.ExerciseID,
      TopicID: topicLoop.TopicID,
      Content: 'Vòng lặp for i in range(1, 5): sẽ duyệt qua các giá trị nào của i?',
      QuestionType: 'multipleChoice',
      Points: 4.00,
      Explanation: 'range(1, 5) sinh các giá trị 1, 2, 3, 4.',
    },
  });
  const c1Eq1A1 = await prisma.answers.create({ data: { QuestionID: c1Eq1.QuestionID, Content: '1, 2, 3, 4', IsCorrect: true } });
  const c1Eq1A2 = await prisma.answers.create({ data: { QuestionID: c1Eq1.QuestionID, Content: '1, 2, 3, 4, 5', IsCorrect: false } });
  await prisma.answers.create({ data: { QuestionID: c1Eq1.QuestionID, Content: '0, 1, 2, 3, 4', IsCorrect: false } });

  const c1Eq2 = await prisma.testQuestions.create({
    data: {
      ExerciseID: c1QuizEssay.ExerciseID,
      TopicID: topicLoop.TopicID,
      Content: 'Trình bày sự khác nhau giữa câu lệnh break và continue trong vòng lặp Python, kèm ví dụ ngắn.',
      QuestionType: 'essay',
      Points: 6.00,
      Explanation: 'break kết thúc ngay vòng lặp; continue bỏ qua lượt hiện tại để sang lượt kế tiếp.',
    },
  });

  // Questions for Course 1 Auto Quiz & Coding Exercise
  const c1Aq1 = await prisma.testQuestions.create({
    data: {
      ExerciseID: c1QuizAuto.ExerciseID,
      TopicID: topicVar.TopicID,
      Content: 'Trong Python 3, hàm input() luôn trả về dữ liệu thuộc kiểu nào?',
      QuestionType: 'multipleChoice',
      Points: 10.00,
    },
  });
  const c1Aq1A1 = await prisma.answers.create({ data: { QuestionID: c1Aq1.QuestionID, Content: 'str', IsCorrect: true } });
  const c1CodeQ = await prisma.testQuestions.create({
    data: { ExerciseID: c1Ex1.ExerciseID, TopicID: topicLoop.TopicID, Content: 'Coding Challenge', Points: 10.00 },
  });

  // Questions for Course 3 Essay Quiz (giangvien@gmail.com)
  const c3Eq1 = await prisma.testQuestions.create({
    data: {
      ExerciseID: c3QuizEssay.ExerciseID,
      TopicID: topicInherit.TopicID,
      Content: 'Hàm nào dùng để gọi phương thức của lớp cha từ bên trong lớp con?',
      QuestionType: 'multipleChoice',
      Points: 4.00,
    },
  });
  const c3Eq1A1 = await prisma.answers.create({ data: { QuestionID: c3Eq1.QuestionID, Content: 'super()', IsCorrect: true } });
  const c3Eq1A2 = await prisma.answers.create({ data: { QuestionID: c3Eq1.QuestionID, Content: 'parent()', IsCorrect: false } });
  const c3Eq2 = await prisma.testQuestions.create({
    data: {
      ExerciseID: c3QuizEssay.ExerciseID,
      TopicID: topicInherit.TopicID,
      Content: 'Giải thích ý nghĩa của tính Đa hình (Polymorphism) trong Python kèm ví dụ thực tế.',
      QuestionType: 'essay',
      Points: 6.00,
    },
  });
  const c3CodeQ = await prisma.testQuestions.create({
    data: { ExerciseID: c3Ex1.ExerciseID, TopicID: topicClass.TopicID, Content: 'Coding Challenge', Points: 10.00 },
  });
  const c2CodeQ = await prisma.testQuestions.create({
    data: { ExerciseID: c2Ex1.ExerciseID, TopicID: topicList.TopicID, Content: 'Coding Challenge', Points: 10.00 },
  });
  const c2QuizQ = await prisma.testQuestions.create({
    data: { ExerciseID: c2Quiz1.ExerciseID, TopicID: topicList.TopicID, Content: 'Độ phức tạp tra cứu Dictionary', QuestionType: 'multipleChoice', Points: 10.00 },
  });

  // Helper to create graded attempt with realistic duration (minutes) so Student Analytics & Teacher Grade Distribution look great!
  async function addAttempt({ user, exercise, question, answerId, codeAnswer, score, durationMin, daysBack, status = 'Published', feedback = null }) {
    const start = utcDaysAgo(daysBack, -durationMin);
    const end = utcDaysAgo(daysBack, 0);
    const att = await prisma.testAttempts.create({
      data: {
        UserID: user.UserID,
        ExerciseID: exercise.ExerciseID,
        StartTime: start,
        EndTime: end,
        TotalScore: score,
        GradingStatus: status,
        InstructorFeedback: feedback,
      },
    });
    await prisma.submissions.create({
      data: {
        AttemptID: att.AttemptID,
        QuestionID: question.QuestionID,
        SelectedAnswerID: answerId || null,
        CodeSubmitted: codeAnswer ? JSON.stringify({ question: question.Content, type: 'code', answer: codeAnswer, testCases: [] }) : null,
        IsCorrect: score >= 7,
        ScoreEarned: score,
      },
    });
    return att;
  }

  // Course 1 Attempts across all 5 score bands (35%, 55%, 70%, 85%, 95%) + multi-week history for Thai & Tuan
  await addAttempt({ user: sThai, exercise: c1QuizAuto, question: c1Aq1, answerId: c1Aq1A1.AnswerID, score: 8.5, durationMin: 11, daysBack: 15, feedback: 'Nắm rất chắc kiến thức nhập xuất.' });
  await addAttempt({ user: sThai, exercise: c1Ex1, question: c1CodeQ, codeAnswer: 'n = int(input())\nprint(sum(range(2, n + 1, 2)))', score: 10.0, durationMin: 14, daysBack: 8 });
  await addAttempt({ user: sThai, exercise: c1QuizAuto, question: c1Aq1, answerId: c1Aq1A1.AnswerID, score: 9.5, durationMin: 9, daysBack: 2 });
  await addAttempt({ user: sTuan, exercise: c1QuizAuto, question: c1Aq1, answerId: c1Aq1A1.AnswerID, score: 7.0, durationMin: 12, daysBack: 9 });
  await addAttempt({ user: sTuan, exercise: c1Ex1, question: c1CodeQ, codeAnswer: 'n = int(input())\ns = 0\nfor i in range(2, n+1, 2):\n    s += i\nprint(s)', score: 9.0, durationMin: 16, daysBack: 3 });
  await addAttempt({ user: sAn, exercise: c1QuizAuto, question: c1Aq1, answerId: c1Aq1A1.AnswerID, score: 5.5, durationMin: 10, daysBack: 4 });
  await addAttempt({ user: sLinh, exercise: c1QuizAuto, question: c1Aq1, answerId: null, score: 3.5, durationMin: 8, daysBack: 2 });
  await addAttempt({ user: sHuy, exercise: c1Ex1, question: c1CodeQ, codeAnswer: 'n = int(input())\nprint((n // 2) * (n // 2 + 1))', score: 10.0, durationMin: 7, daysBack: 1 });

  // Course 2 Attempts (for duatth@tdmu.edu.vn default course!)
  await addAttempt({ user: sThai, exercise: c2Ex1, question: c2CodeQ, codeAnswer: 'nums = sorted(set(map(int, input().split())))\nprint(nums[-2])', score: 9.0, durationMin: 12, daysBack: 4 });
  await addAttempt({ user: sTuan, exercise: c2Quiz1, question: c2QuizQ, answerId: null, score: 7.5, durationMin: 9, daysBack: 3 });
  await addAttempt({ user: sAn, exercise: c2Quiz2, question: c2QuizQ, answerId: null, score: 5.0, durationMin: 11, daysBack: 2 });

  // Course 1 Essay Quiz: 1 Published (Thai) + 1 PendingReview (An — shows in /teacher/essay-grading for duatth!)
  const c1EssayPub = await prisma.testAttempts.create({
    data: {
      UserID: sThai.UserID,
      ExerciseID: c1QuizEssay.ExerciseID,
      StartTime: utcDaysAgo(3, -15),
      EndTime: utcDaysAgo(3, 0),
      TotalScore: 8.00,
      GradingStatus: 'Published',
      InstructorFeedback: 'Giải thích rõ sự khác biệt giữa break và continue, ví dụ minh họa súc tích.',
    },
  });
  await prisma.submissions.createMany({
    data: [
      { AttemptID: c1EssayPub.AttemptID, QuestionID: c1Eq1.QuestionID, SelectedAnswerID: c1Eq1A1.AnswerID, IsCorrect: true, ScoreEarned: 4.00 },
      {
        AttemptID: c1EssayPub.AttemptID,
        QuestionID: c1Eq2.QuestionID,
        CodeSubmitted: JSON.stringify({
          question: c1Eq2.Content,
          type: 'essay',
          answer: 'Câu lệnh break dùng để thoát hoàn toàn khỏi vòng lặp ngay lập tức, trong khi continue chỉ bỏ qua các câu lệnh phía sau ở lần lặp hiện tại để chuyển sang lần lặp kế tiếp.',
        }),
        IsCorrect: true,
        ScoreEarned: 4.00,
      },
    ],
  });

  const c1EssayPending = await prisma.testAttempts.create({
    data: {
      UserID: sAn.UserID,
      ExerciseID: c1QuizEssay.ExerciseID,
      StartTime: utcDaysAgo(1, -13),
      EndTime: utcDaysAgo(1, 0),
      TotalScore: 4.00,
      GradingStatus: 'PendingReview',
    },
  });
  await prisma.submissions.createMany({
    data: [
      { AttemptID: c1EssayPending.AttemptID, QuestionID: c1Eq1.QuestionID, SelectedAnswerID: c1Eq1A1.AnswerID, IsCorrect: true, ScoreEarned: 4.00 },
      {
        AttemptID: c1EssayPending.AttemptID,
        QuestionID: c1Eq2.QuestionID,
        CodeSubmitted: JSON.stringify({
          question: c1Eq2.Content,
          type: 'essay',
          answer: 'Em hiểu break là dừng hẳn vòng lặp (ví dụ khi đã tìm thấy phần tử cần tìm), còn continue là bỏ qua bước hiện tại (ví dụ bỏ qua các số âm khi tính tổng số dương).',
        }),
        IsCorrect: false,
        ScoreEarned: 0.00,
      },
    ],
  });

  // Course 3 Attempts (for giangvien@gmail.com) across 5 score bands + 1 PendingReview Essay!
  await addAttempt({ user: sTuan, exercise: c3Ex1, question: c3CodeQ, codeAnswer: 'a, b = map(int, input().split())\nprint(a*b, 2*(a+b))', score: 9.5, durationMin: 13, daysBack: 6 });
  await addAttempt({ user: sThai, exercise: c3Ex1, question: c3CodeQ, codeAnswer: 'a, b = map(int, input().split())\nprint(a*b, 2*(a+b))', score: 8.5, durationMin: 11, daysBack: 4 });
  await addAttempt({ user: sAn, exercise: c3Ex1, question: c3CodeQ, codeAnswer: 'print(15, 16)', score: 5.0, durationMin: 9, daysBack: 3 });
  await addAttempt({ user: sHuy, exercise: c3Ex1, question: c3CodeQ, codeAnswer: 'a, b = map(int, input().split())\nprint(a*b, 2*(a+b))', score: 10.0, durationMin: 8, daysBack: 1 });

  const c3EssayPending = await prisma.testAttempts.create({
    data: {
      UserID: sTuan.UserID,
      ExerciseID: c3QuizEssay.ExerciseID,
      StartTime: utcDaysAgo(0, -45),
      EndTime: utcDaysAgo(0, -30),
      TotalScore: 4.00,
      GradingStatus: 'PendingReview',
    },
  });
  await prisma.submissions.createMany({
    data: [
      { AttemptID: c3EssayPending.AttemptID, QuestionID: c3Eq1.QuestionID, SelectedAnswerID: c3Eq1A1.AnswerID, IsCorrect: true, ScoreEarned: 4.00 },
      {
        AttemptID: c3EssayPending.AttemptID,
        QuestionID: c3Eq2.QuestionID,
        CodeSubmitted: JSON.stringify({
          question: c3Eq2.Content,
          type: 'essay',
          answer: 'Tính đa hình cho phép các lớp con khác nhau (như HinhTron, HinhChuNhat) cùng định nghĩa phương thức dien_tich() và được gọi thống nhất qua cùng một giao diện.',
        }),
        IsCorrect: false,
        ScoreEarned: 0.00,
      },
    ],
  });

  // =========================================================================
  // 7. LEARNING ACTIVITIES (trải đều cả 7 ngày gần nhất cho biểu đồ Admin + Student)
  // =========================================================================
  await prisma.learningActivities.createMany({
    data: [
      // Multi-week lesson study sessions (ExerciseID: null) so /student/analytics "Thời gian học" shows multi-week bars!
      { UserID: sThai.UserID, CourseID: course1.CourseID, LessonID: l1.LessonID, ActionType: 'LessonTime', TimeSpentSeconds: 1500, IsCompleted: false, CreatedAt: dbDaysAgo(16) },
      { UserID: sThai.UserID, CourseID: course1.CourseID, LessonID: l2.LessonID, ActionType: 'LessonTime', TimeSpentSeconds: 1800, IsCompleted: false, CreatedAt: dbDaysAgo(9) },
      { UserID: sTuan.UserID, CourseID: course3.CourseID, LessonID: c3L1.LessonID, ActionType: 'LessonTime', TimeSpentSeconds: 1620, IsCompleted: false, CreatedAt: dbDaysAgo(10) },
      // Last 7 days daily curve (days 6 -> 0)
      { UserID: sThai.UserID, CourseID: course1.CourseID, LessonID: l1.LessonID, ActionType: 'LessonCompleted', TimeSpentSeconds: 1200, IsCompleted: true, CreatedAt: dbDaysAgo(6, -2) },
      { UserID: sTuan.UserID, CourseID: course1.CourseID, LessonID: l1.LessonID, ActionType: 'LessonCompleted', TimeSpentSeconds: 1100, IsCompleted: true, CreatedAt: dbDaysAgo(6, -1) },
      { UserID: sThai.UserID, CourseID: course1.CourseID, LessonID: l2.LessonID, ActionType: 'LessonCompleted', TimeSpentSeconds: 1650, IsCompleted: true, CreatedAt: dbDaysAgo(5, -3) },
      { UserID: sAn.UserID, CourseID: course1.CourseID, LessonID: l1.LessonID, ActionType: 'LessonCompleted', TimeSpentSeconds: 1320, IsCompleted: true, CreatedAt: dbDaysAgo(5, -2) },
      { UserID: sHuy.UserID, CourseID: course3.CourseID, LessonID: c3L1.LessonID, ActionType: 'LessonCompleted', TimeSpentSeconds: 1400, IsCompleted: true, CreatedAt: dbDaysAgo(5, -1) },
      { UserID: sTuan.UserID, CourseID: course3.CourseID, LessonID: c3L1.LessonID, ActionType: 'LessonCompleted', TimeSpentSeconds: 1500, IsCompleted: true, CreatedAt: dbDaysAgo(4, -3) },
      { UserID: sThai.UserID, CourseID: course3.CourseID, LessonID: c3L1.LessonID, ActionType: 'LessonCompleted', TimeSpentSeconds: 1280, IsCompleted: true, CreatedAt: dbDaysAgo(4, -2) },
      { UserID: sLinh.UserID, CourseID: course1.CourseID, LessonID: l1.LessonID, ActionType: 'LessonCompleted', TimeSpentSeconds: 980, IsCompleted: true, CreatedAt: dbDaysAgo(4, -1) },
      { UserID: sThai.UserID, CourseID: course1.CourseID, LessonID: l3.LessonID, ActionType: 'LessonCompleted', TimeSpentSeconds: 1950, IsCompleted: true, CreatedAt: dbDaysAgo(3, -4) },
      { UserID: sThai.UserID, CourseID: course1.CourseID, ExerciseID: c1QuizEssay.ExerciseID, ActionType: 'Submit Quiz', TimeSpentSeconds: 900, Score: 8.00, IsCompleted: true, CreatedAt: dbDaysAgo(3, -3) },
      { UserID: sTuan.UserID, CourseID: course1.CourseID, LessonID: l2.LessonID, ActionType: 'LessonCompleted', TimeSpentSeconds: 1420, IsCompleted: true, CreatedAt: dbDaysAgo(3, -2) },
      { UserID: sAn.UserID, CourseID: course3.CourseID, LessonID: c3L1.LessonID, ActionType: 'LessonCompleted', TimeSpentSeconds: 1150, IsCompleted: true, CreatedAt: dbDaysAgo(3, -1) },
      { UserID: sThai.UserID, CourseID: course1.CourseID, ExerciseID: c1QuizAuto.ExerciseID, ActionType: 'Submit Quiz', TimeSpentSeconds: 540, Score: 9.50, IsCompleted: true, CreatedAt: dbDaysAgo(2, -3) },
      { UserID: sTuan.UserID, CourseID: course4.CourseID, LessonID: c4L1.LessonID, ActionType: 'LessonCompleted', TimeSpentSeconds: 1680, IsCompleted: true, CreatedAt: dbDaysAgo(2, -2) },
      { UserID: sHuy.UserID, CourseID: course3.CourseID, LessonID: c3L2.LessonID, ActionType: 'LessonCompleted', TimeSpentSeconds: 1750, IsCompleted: true, CreatedAt: dbDaysAgo(2, -1) },
      { UserID: sAn.UserID, CourseID: course1.CourseID, LessonID: l2.LessonID, ActionType: 'LessonCompleted', TimeSpentSeconds: 1380, IsCompleted: true, CreatedAt: dbDaysAgo(1, -4) },
      { UserID: sAn.UserID, CourseID: course1.CourseID, ExerciseID: c1QuizEssay.ExerciseID, ActionType: 'Submit Quiz', TimeSpentSeconds: 780, Score: 4.00, IsCompleted: true, CreatedAt: dbDaysAgo(1, -3) },
      { UserID: sHuy.UserID, CourseID: course1.CourseID, ExerciseID: c1Ex1.ExerciseID, ActionType: 'Submit Code', TimeSpentSeconds: 420, Score: 10.00, IsCompleted: true, CreatedAt: dbDaysAgo(1, -2) },
      { UserID: sThai.UserID, CourseID: course2.CourseID, LessonID: c2L1.LessonID, ActionType: 'LessonCompleted', TimeSpentSeconds: 1600, IsCompleted: true, CreatedAt: dbDaysAgo(1, -1) },
      // Today's activities
      { UserID: sThai.UserID, CourseID: course1.CourseID, LessonID: l4.LessonID, ActionType: 'LessonTime', TimeSpentSeconds: 1350, IsCompleted: false, CreatedAt: dbDaysAgo(0, -3) },
      { UserID: sTuan.UserID, CourseID: course3.CourseID, LessonID: c3L2.LessonID, ActionType: 'LessonTime', TimeSpentSeconds: 1480, IsCompleted: false, CreatedAt: dbDaysAgo(0, -2) },
      { UserID: sTuan.UserID, CourseID: course3.CourseID, ExerciseID: c3QuizEssay.ExerciseID, ActionType: 'Submit Quiz', TimeSpentSeconds: 900, Score: 4.00, IsCompleted: true, CreatedAt: dbDaysAgo(0, -1) },
    ],
  });

  // =========================================================================
  // 8. STUDENT TOPIC PROGRESS (có đủ chủ đề mạnh >=80% và chủ đề khó <60% cho cả 2 GV)
  // =========================================================================
  await prisma.studentTopicProgress.createMany({
    data: [
      // Course 1 (duatth@tdmu.edu.vn)
      { UserID: sThai.UserID, TopicID: topicVar.TopicID, TotalQuestionsAttempted: 8, CorrectAnswers: 7, WrongAnswers: 1, AverageScore: 90.00, MasteryLevel: 88.00, LastAttemptAt: utcDaysAgo(2) },
      { UserID: sThai.UserID, TopicID: topicLoop.TopicID, TotalQuestionsAttempted: 6, CorrectAnswers: 3, WrongAnswers: 3, AverageScore: 54.00, MasteryLevel: 50.00, LastAttemptAt: utcDaysAgo(1) },
      { UserID: sThai.UserID, TopicID: topicFunc.TopicID, TotalQuestionsAttempted: 4, CorrectAnswers: 1, WrongAnswers: 3, AverageScore: 42.00, MasteryLevel: 38.00, LastAttemptAt: utcDaysAgo(1) },
      { UserID: sAn.UserID, TopicID: topicVar.TopicID, TotalQuestionsAttempted: 5, CorrectAnswers: 4, WrongAnswers: 1, AverageScore: 78.00, MasteryLevel: 80.00, LastAttemptAt: utcDaysAgo(3) },
      { UserID: sAn.UserID, TopicID: topicLoop.TopicID, TotalQuestionsAttempted: 5, CorrectAnswers: 2, WrongAnswers: 3, AverageScore: 45.00, MasteryLevel: 42.00, LastAttemptAt: utcDaysAgo(1) },
      { UserID: sLinh.UserID, TopicID: topicFunc.TopicID, TotalQuestionsAttempted: 4, CorrectAnswers: 1, WrongAnswers: 3, AverageScore: 35.00, MasteryLevel: 32.00, LastAttemptAt: utcDaysAgo(2) },
      // Course 2 (duatth@tdmu.edu.vn)
      { UserID: sThai.UserID, TopicID: topicList.TopicID, TotalQuestionsAttempted: 5, CorrectAnswers: 4, WrongAnswers: 1, AverageScore: 84.00, MasteryLevel: 82.00, LastAttemptAt: utcDaysAgo(2) },
      { UserID: sThai.UserID, TopicID: topicSearch.TopicID, TotalQuestionsAttempted: 5, CorrectAnswers: 2, WrongAnswers: 3, AverageScore: 46.00, MasteryLevel: 44.00, LastAttemptAt: utcDaysAgo(1) },
      { UserID: sTuan.UserID, TopicID: topicSearch.TopicID, TotalQuestionsAttempted: 4, CorrectAnswers: 1, WrongAnswers: 3, AverageScore: 38.00, MasteryLevel: 36.00, LastAttemptAt: utcDaysAgo(1) },
      // Course 3 (giangvien@gmail.com)
      { UserID: sTuan.UserID, TopicID: topicClass.TopicID, TotalQuestionsAttempted: 6, CorrectAnswers: 5, WrongAnswers: 1, AverageScore: 86.00, MasteryLevel: 84.00, LastAttemptAt: utcDaysAgo(2) },
      { UserID: sTuan.UserID, TopicID: topicInherit.TopicID, TotalQuestionsAttempted: 5, CorrectAnswers: 2, WrongAnswers: 3, AverageScore: 46.00, MasteryLevel: 44.00, LastAttemptAt: utcDaysAgo(0) },
      { UserID: sAn.UserID, TopicID: topicInherit.TopicID, TotalQuestionsAttempted: 4, CorrectAnswers: 1, WrongAnswers: 3, AverageScore: 40.00, MasteryLevel: 38.00, LastAttemptAt: utcDaysAgo(1) },
    ],
  });

  await prisma.studentLearningStats.createMany({
    data: [
      { UserID: sThai.UserID, CourseID: course1.CourseID, TotalTimeSpentSeconds: 9990, AverageScore: 9.00, LastActive: dbDaysAgo(0, -1) },
      { UserID: sTuan.UserID, CourseID: course3.CourseID, TotalTimeSpentSeconds: 5500, AverageScore: 8.50, LastActive: dbDaysAgo(0, -1) },
      { UserID: sAn.UserID, CourseID: course1.CourseID, TotalTimeSpentSeconds: 3480, AverageScore: 5.50, LastActive: dbDaysAgo(1) },
    ],
  });

  // =========================================================================
  // 9. AI GENERATIONS & PERSONALIZED LEARNING PATHS (rải khung giờ hôm nay cho biểu đồ AI!)
  // =========================================================================
  const todayStartDb = new Date(dbNow);
  todayStartDb.setUTCHours(0, 0, 0, 0);
  const currentDbHour = dbNow.getUTCHours();
  const safeTodayHour = (h) => {
    const d = new Date(todayStartDb);
    d.setUTCHours(Math.min(h, Math.max(0, currentDbHour)), 15, 0, 0);
    return d;
  };

  // AI Path 1: Thai on Course 1
  const profThai = await prisma.learningProfiles.create({
    data: {
      UserID: sThai.UserID,
      CourseID: course1.CourseID,
      AnalyzedStrengths: JSON.stringify(['Chương 1: Làm quen với Python (88%)']),
      AnalyzedWeaknesses: JSON.stringify(['Chương 2: Cấu trúc điều khiển (50%)', 'Chương 3: Hàm và Module trong Python (38%)']),
      OverallMastery: 58.67,
      LearningLevel: 'Intermediate',
      CreatedAt: safeTodayHour(8),
    },
  });
  const ctxThai = await prisma.learningContexts.create({
    data: {
      ProfileID: profThai.ProfileID,
      ActivityDataJSON: JSON.stringify([{ action: 'Submit Quiz', score: 8.0 }, { action: 'Submit Code', score: 10.0 }]),
      PerformanceDataJSON: JSON.stringify({ overallMastery: 58.67, learningLevel: 'Intermediate' }),
      CreatedAt: safeTodayHour(8),
    },
  });
  const genThai = await prisma.aIGenerations.create({
    data: {
      ContextID: ctxThai.ContextID,
      Provider: 'gemini',
      ModelName: 'gemini-2.5-flash',
      PromptText: 'Phân tích năng lực học tập Python và sinh lộ trình cá nhân hóa cho học viên Lê Huỳnh Quốc Thái.',
      PromptTokens: 460,
      CompletionTokens: 235,
      RawAIResponse: JSON.stringify({ pathTitle: 'Lộ trình củng cố Cấu trúc điều khiển & Hàm Python' }),
      ProcessingTimeMs: 1380,
      Status: 'Success',
      GeneratedAt: safeTodayHour(8),
    },
  });
  const pathThai = await prisma.learningPaths.create({
    data: {
      UserID: sThai.UserID,
      CourseID: course1.CourseID,
      GenerationID: genThai.GenerationID,
      Title: 'Lộ trình củng cố Cấu trúc điều khiển & Hàm Python',
      Status: 'Active',
      CreatedAt: safeTodayHour(8),
    },
  });
  await prisma.learningPathItems.createMany({
    data: [
      {
        PathID: pathThai.PathID,
        TargetTopicID: topicLoop.TopicID,
        TargetLessonID: l3.LessonID,
        RecommendationReason: 'Mức nắm vững Chương 2 mới đạt 50%; cần ôn kỹ cơ chế thoát lặp và kiểm soát điều kiện dừng.',
        OrderIndex: 1,
        IsCompleted: true,
      },
      {
        PathID: pathThai.PathID,
        TargetTopicID: topicLoop.TopicID,
        TargetExerciseID: c1Ex1.ExerciseID,
        RecommendationReason: 'Luyện tập tính tổng số chẵn để thành thạo bước nhảy trong hàm range().',
        OrderIndex: 2,
        IsCompleted: true,
      },
      {
        PathID: pathThai.PathID,
        TargetTopicID: topicFunc.TopicID,
        TargetLessonID: l4.LessonID,
        RecommendationReason: 'Chủ đề Hàm hiện đạt 38%; cần học kỹ cách tách hàm con và truyền tham số.',
        OrderIndex: 3,
        IsCompleted: false,
      },
      {
        PathID: pathThai.PathID,
        TargetTopicID: topicFunc.TopicID,
        TargetExerciseID: c1Ex2.ExerciseID,
        RecommendationReason: 'Áp dụng viết hàm is_prime(n) kiểm tra số nguyên tố với các test case ẩn.',
        OrderIndex: 4,
        IsCompleted: false,
      },
    ],
  });

  // AI Path 2: Tuan (hocvien@gmail.com) on Course 3 + historical AI generations across today's hours
  const profTuan = await prisma.learningProfiles.create({
    data: {
      UserID: sTuan.UserID,
      CourseID: course3.CourseID,
      AnalyzedStrengths: JSON.stringify(['Chương 1: Lớp (Class) và Đối tượng (Object) (84%)']),
      AnalyzedWeaknesses: JSON.stringify(['Chương 2: Kế thừa và Đa hình trong Python (44%)']),
      OverallMastery: 64.00,
      LearningLevel: 'Intermediate',
      CreatedAt: safeTodayHour(14),
    },
  });
  const ctxTuan = await prisma.learningContexts.create({
    data: {
      ProfileID: profTuan.ProfileID,
      ActivityDataJSON: JSON.stringify([{ action: 'Submit Code', score: 9.5 }]),
      PerformanceDataJSON: JSON.stringify({ overallMastery: 64.0, learningLevel: 'Intermediate' }),
      CreatedAt: safeTodayHour(14),
    },
  });
  const genTuan = await prisma.aIGenerations.create({
    data: {
      ContextID: ctxTuan.ContextID,
      Provider: 'gemini',
      ModelName: 'gemini-2.5-flash',
      PromptText: 'Phân tích năng lực OOP Python và đề xuất lộ trình cho học viên Phạm Minh Tuấn.',
      PromptTokens: 430,
      CompletionTokens: 210,
      RawAIResponse: JSON.stringify({ pathTitle: 'Lộ trình làm chủ Kế thừa & Đa hình OOP Python' }),
      ProcessingTimeMs: 1240,
      Status: 'Success',
      GeneratedAt: safeTodayHour(14),
    },
  });
  // Extra AI generations across today's hours (10h, 16h, 20h) & earlier days for Admin charts
  await prisma.aIGenerations.createMany({
    data: [
      { ContextID: ctxThai.ContextID, Provider: 'gemini', ModelName: 'gemini-2.5-flash', PromptText: 'Tái phân tích tiến độ vòng lặp.', ProcessingTimeMs: 1190, Status: 'Success', GeneratedAt: dbDaysAgo(4) },
      { ContextID: ctxThai.ContextID, Provider: 'gemini', ModelName: 'gemini-2.5-flash', PromptText: 'Đề xuất bài tập hàm Python.', ProcessingTimeMs: 1310, Status: 'Success', GeneratedAt: safeTodayHour(10) },
      { ContextID: ctxTuan.ContextID, Provider: 'gemini', ModelName: 'gemini-2.5-flash', PromptText: 'Cập nhật lộ trình OOP.', ProcessingTimeMs: 1420, Status: 'Success', GeneratedAt: safeTodayHour(16) },
      { ContextID: ctxTuan.ContextID, Provider: 'gemini', ModelName: 'gemini-2.5-flash', PromptText: 'Tối ưu bài tập kế thừa super().', ProcessingTimeMs: 1275, Status: 'Success', GeneratedAt: safeTodayHour(20) },
    ],
  });

  const pathTuan = await prisma.learningPaths.create({
    data: {
      UserID: sTuan.UserID,
      CourseID: course3.CourseID,
      GenerationID: genTuan.GenerationID,
      Title: 'Lộ trình làm chủ Kế thừa & Đa hình OOP Python',
      Status: 'Active',
      CreatedAt: safeTodayHour(14),
    },
  });
  await prisma.learningPathItems.createMany({
    data: [
      {
        PathID: pathTuan.PathID,
        TargetTopicID: topicClass.TopicID,
        TargetLessonID: c3L1.LessonID,
        RecommendationReason: 'Rà soát lại cách tổ chức thuộc tính đối tượng trước khi mở rộng sang lớp con.',
        OrderIndex: 1,
        IsCompleted: true,
      },
      {
        PathID: pathTuan.PathID,
        TargetTopicID: topicClass.TopicID,
        TargetExerciseID: c3Ex1.ExerciseID,
        RecommendationReason: 'Hoàn thiện bài tập lớp HinhChuNhat để chuẩn hóa kỹ năng viết phương thức.',
        OrderIndex: 2,
        IsCompleted: true,
      },
      {
        PathID: pathTuan.PathID,
        TargetTopicID: topicInherit.TopicID,
        TargetLessonID: c3L2.LessonID,
        RecommendationReason: 'Chủ đề Kế thừa và Đa hình đang ở mức 44%; cần học kỹ cơ chế super().__init__().',
        OrderIndex: 3,
        IsCompleted: false,
      },
      {
        PathID: pathTuan.PathID,
        TargetTopicID: topicInherit.TopicID,
        TargetExerciseID: c3QuizAuto.ExerciseID,
        RecommendationReason: 'Làm bài Quiz củng cố kiến thức tổng hợp về Class và kế thừa.',
        OrderIndex: 4,
        IsCompleted: false,
      },
    ],
  });

  // =========================================================================
  // 10. NOTIFICATIONS (cho cả 2 học viên chính & giảng viên)
  // =========================================================================
  await prisma.notifications.createMany({
    data: [
      {
        UserID: sThai.UserID,
        Title: 'Lộ trình học tập AI mới đã sẵn sàng',
        Message: 'Hệ thống AI đã phân tích kết quả làm bài và đề xuất 4 bước củng cố Chương 2 & Chương 3.',
        IsRead: false,
        NotificationType: 'LearningPath',
        ActionLabel: 'Xem lộ trình',
        ActionUrl: '/student/learning-path',
      },
      {
        UserID: sThai.UserID,
        Title: 'Đã có điểm bài tự luận: Quiz 2 Cấu trúc điều khiển',
        Message: 'ThS. Trần Hữu Duật đã chấm và công bố kết quả bài làm của bạn (Điểm: 8/10).',
        IsRead: false,
        NotificationType: 'Quiz',
        ActionLabel: 'Xem phân tích',
        ActionUrl: '/student/analytics',
      },
      {
        UserID: sTuan.UserID,
        Title: 'Lộ trình học tập OOP cá nhân hóa đã tạo thành công',
        Message: 'Xem ngay 4 bước ôn tập chuyên sâu về Kế thừa và Đa hình trong khóa OOP với Python.',
        IsRead: false,
        NotificationType: 'LearningPath',
        ActionLabel: 'Mở lộ trình',
        ActionUrl: '/student/learning-path',
      },
      {
        UserID: teacherDuat.UserID,
        Title: 'Có bài tự luận mới đang chờ chấm',
        Message: 'Học viên Nguyễn Hoàng An vừa nộp bài Quiz 2: Kiểm tra Cấu trúc điều khiển & Tự luận Vòng lặp.',
        IsRead: false,
        NotificationType: 'Course',
        ActionLabel: 'Chấm bài',
        ActionUrl: '/teacher/essay-grading',
      },
      {
        UserID: teacherGv.UserID,
        Title: 'Có bài tự luận mới đang chờ chấm',
        Message: 'Học viên Phạm Minh Tuấn vừa nộp bài Quiz 2: Kiểm tra Kế thừa & Tự luận Đa hình.',
        IsRead: false,
        NotificationType: 'Course',
        ActionLabel: 'Chấm bài',
        ActionUrl: '/teacher/essay-grading',
      },
    ],
  });

  console.log('Đã khởi tạo thành công toàn bộ dữ liệu mẫu chuẩn cho hệ thống!');
  console.log('Danh sách tài khoản sử dụng ngay (mật khẩu chung: 123456):');
  console.log(' - Admin:      admin@gmail.com         | admin@pylearn.edu.vn');
  console.log(' - Giảng viên: duatth@tdmu.edu.vn      | giangvien@gmail.com | gv.python@tdmu.edu.vn');
  console.log(' - Học viên:   thai@student.tdmu.edu.vn | hocvien@gmail.com   | an.nguyen@student.tdmu.edu.vn');
}

main()
  .catch((err) => {
    console.error('Lỗi khi khởi tạo dữ liệu mẫu:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
