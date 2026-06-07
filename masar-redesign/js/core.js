/**
 * core.js — نواة منصة مسار
 * ================================================
 * يقوم هذا الملف بثلاثة أدوار رئيسية:
 *   1. تحميل البيانات ديناميكياً من data.json
 *   2. إدارة حالة التطبيق (localStorage)
 *   3. توفير الدوال المساعدة المشتركة بين جميع الصفحات
 *
 * نظام التحديث الديناميكي:
 *   - يتم جلب data.json عند كل تحميل للصفحة
 *   - أي تعديل في data.json ينعكس فوراً على الموقع
 *   - بيانات المستخدمين والتقدم تُحفظ في localStorage
 * ================================================
 */

// ── قاعدة بيانات التطبيق (تُملأ من data.json) ──────────────────────────
let DB = null;

/**
 * تحميل البيانات من data.json بشكل غير متزامن.
 * يجب استدعاؤها عند بداية كل صفحة قبل استخدام DB.
 * @returns {Promise<void>}
 */
async function loadData() {
  try {
    const response = await fetch('data.json?v=' + Date.now()); // منع التخزين المؤقت
    if (!response.ok) throw new Error('فشل تحميل البيانات');
    DB = await response.json();

    // دعم التعديلات من لوحة الإدارة: تطبيق الإصدار المحلي إن وُجد
    const customCourses = STATE.customCourses;
    const customInstructors = STATE.customInstructors;
    if (customCourses) DB.courses = customCourses;
    if (customInstructors) DB.instructors = customInstructors;

    // إضافة دوال المساعدة على كائن DB
    DB.getInstructor  = (id) => DB.instructors.find(i => i.id === id);
    DB.getRoadmap     = (id) => DB.roadmaps.find(r => r.id === id);
    DB.getCourse      = (id) => DB.courses.find(c => c.id === id);
    DB.getLessons     = (courseId) => DB.lessons[courseId] || [];
    DB.getLesson      = (courseId, lessonId) =>
      (DB.lessons[courseId] || []).find(l => l.id === lessonId);

    return DB;
  } catch (err) {
    console.error('خطأ في تحميل data.json:', err);
    // في حال الفشل، نستخدم DB فارغاً لتجنب الأعطال
    DB = { courses: [], instructors: [], roadmaps: [], lessons: {}, platform: {} };
    DB.getInstructor = () => null;
    DB.getRoadmap    = () => null;
    DB.getCourse     = () => null;
    DB.getLessons    = () => [];
    DB.getLesson     = () => null;
  }
}

// ── إدارة الحالة (State Management) ─────────────────────────────────────
/**
 * كائن STATE يوفر وصولاً موحداً لبيانات المستخدم المحفوظة.
 * كل خاصية هي getter/setter يتعامل مع localStorage مباشرة.
 */
const STATE = {
  // بيانات المستخدم الحالي
  get user()             { return JSON.parse(localStorage.getItem('masar_user') || 'null'); },
  set user(v)            { localStorage.setItem('masar_user', JSON.stringify(v)); },

  // خريطة تقدم الطالب: { courseId: { lessonId: true } }
  get progress()         { return JSON.parse(localStorage.getItem('masar_progress') || '{}'); },
  set progress(v)        { localStorage.setItem('masar_progress', JSON.stringify(v)); },

  // نقاط الخبرة (XP)
  get xp()               { return parseInt(localStorage.getItem('masar_xp') || '0'); },
  set xp(v)              { localStorage.setItem('masar_xp', String(v)); },

  // قائمة كل المستخدمين المسجلين
  get users()            { return JSON.parse(localStorage.getItem('masar_users') || '[]'); },
  set users(v)           { localStorage.setItem('masar_users', JSON.stringify(v)); },

  // الكورسات المعدَّلة من لوحة الإدارة (تطغى على data.json)
  get customCourses()    { return JSON.parse(localStorage.getItem('masar_custom_courses') || 'null'); },
  set customCourses(v)   { localStorage.setItem('masar_custom_courses', JSON.stringify(v)); },

  // المدربون المعدَّلون من لوحة الإدارة
  get customInstructors(){ return JSON.parse(localStorage.getItem('masar_custom_instructors') || 'null'); },
  set customInstructors(v){ localStorage.setItem('masar_custom_instructors', JSON.stringify(v)); }
};

// ── دوال التقدم والـ XP ───────────────────────────────────────────────────

/**
 * تسجيل درس كمشاهَد وإضافة XP للطالب.
 * @param {number} courseId - معرّف الكورس
 * @param {number} lessonId - معرّف الدرس
 * @returns {boolean} true إذا كانت المشاهدة جديدة
 */
function markLessonWatched(courseId, lessonId) {
  const p = STATE.progress;
  if (!p[courseId]) p[courseId] = {};
  if (!p[courseId][lessonId]) {
    p[courseId][lessonId] = true;  // تسجيل المشاهدة
    STATE.progress = p;
    STATE.xp = STATE.xp + 10;     // +10 XP لكل درس
    return true; // مشاهدة جديدة
  }
  return false; // سبق مشاهدته
}

/**
 * التحقق من مشاهدة درس معين.
 * @param {number} courseId
 * @param {number} lessonId
 * @returns {boolean}
 */
function isLessonWatched(courseId, lessonId) {
  const p = STATE.progress;
  return !!(p[courseId] && p[courseId][lessonId]);
}

/**
 * حساب نسبة إتمام كورس معين.
 * @param {number} courseId
 * @returns {number} نسبة مئوية 0-100
 */
function getCourseProgress(courseId) {
  const p = STATE.progress[courseId] || {};
  const lessons = DB.getLessons(courseId);
  if (!lessons.length) return 0;
  return Math.round(Object.keys(p).length / lessons.length * 100);
}

// ── نظام المستويات ──────────────────────────────────────────────────────
/**
 * إرجاع معلومات مستوى الطالب بناءً على XP.
 * @param {number} xp - نقاط الخبرة
 * @returns {{ level: number, title: string, next: number }}
 */
function getLevel(xp) {
  if (xp < 50)   return { level: 1, title: "مبتدئ",  next: 50 };
  if (xp < 150)  return { level: 2, title: "متعلم",  next: 150 };
  if (xp < 300)  return { level: 3, title: "متقدم",  next: 300 };
  if (xp < 500)  return { level: 4, title: "محترف",  next: 500 };
  if (xp < 800)  return { level: 5, title: "خبير",   next: 800 };
  return           { level: 6, title: "أسطورة", next: 9999 };
}

/** نقاط بداية كل مستوى — للحساب الدقيق لشريط التقدم */
const LEVEL_BASES = [0, 0, 50, 150, 300, 500, 800];

// ── دوال المساعدة العامة ─────────────────────────────────────────────────

/** طلب تسجيل الدخول — يعيد توجيه إذا لم يكن هناك مستخدم */
function requireAuth() {
  if (!STATE.user) { window.location.href = 'login.html'; return false; }
  return true;
}

/** تسجيل الخروج */
function logout() {
  STATE.user = null;
  window.location.href = 'login.html';
}

/** استخراج معامل من URL */
function getParam(key) {
  return new URLSearchParams(window.location.search).get(key);
}

/** تنسيق الأرقام بالعربية */
function formatNum(n) {
  return Number(n).toLocaleString('ar-EG');
}

// ── بناء شريط التنقل ──────────────────────────────────────────────────────
/**
 * يُنشئ HTML شريط التنقل بناءً على الصفحة الحالية وحالة تسجيل الدخول.
 * @param {string} activePage - معرّف الصفحة النشطة
 * @returns {string} HTML شريط التنقل
 */
function buildNav(activePage) {
  const user = STATE.user;

  // روابط التنقل الأساسية
  const navLinks = [
    { href: 'index.html',   label: 'الرئيسية', id: 'home' },
    { href: 'courses.html', label: 'الكورسات', id: 'courses' },
    { href: 'profile.html', label: 'ملفي',     id: 'profile' },
  ];

  // رابط الإدارة للمديرين فقط
  if (user && user.role === 'admin') {
    navLinks.push({ href: 'admin.html', label: 'الإدارة', id: 'admin' });
  }

  const links = navLinks.map(l =>
    `<a href="${l.href}" class="nav-link ${activePage === l.id ? 'active' : ''}">${l.label}</a>`
  ).join('');

  const xp  = STATE.xp;
  const lvl = getLevel(xp);

  // قسم المستخدم: إذا مسجل يظهر الأفاتار، وإلا زر تسجيل الدخول
  const authSection = user
    ? `<div class="nav-user">
        <span class="nav-xp">⚡ ${xp} XP</span>
        <span class="nav-level">Lv.${lvl.level} ${lvl.title}</span>
        <div class="nav-avatar" onclick="document.getElementById('nav-menu').classList.toggle('open')" title="${user.name}">
          ${user.name.charAt(0)}
        </div>
        <div class="nav-dropdown" id="nav-menu">
          <a href="profile.html">👤 الملف الشخصي</a>
          ${user.role === 'admin' ? '<a href="admin.html">🛡️ لوحة الإدارة</a>' : ''}
          <a href="#" onclick="logout()">🚪 تسجيل الخروج</a>
        </div>
      </div>`
    : `<a href="login.html" class="btn-primary btn-sm">دخول</a>`;

  return `
    <nav class="navbar" id="main-navbar">
      <div class="container nav-inner">
        <a href="index.html" class="nav-logo">
          <div class="logo-badge">🎓</div>
          <span>منصة <span class="gold">مسار</span></span>
        </a>
        <div class="nav-links" id="nav-links-menu">${links}</div>
        ${authSection}
        <button class="nav-toggle" onclick="toggleMobileMenu()" aria-label="القائمة">☰</button>
      </div>
    </nav>`;
}

/** فتح/إغلاق قائمة المحمول */
function toggleMobileMenu() {
  document.getElementById('nav-links-menu')?.classList.toggle('open');
}

// إغلاق القائمة المنسدلة عند الضغط خارجها
document.addEventListener('click', e => {
  const menu = document.getElementById('nav-menu');
  if (menu && !e.target.closest('.nav-user')) menu.classList.remove('open');
});

// ── تأثير Scroll على الـ Navbar ─────────────────────────────────────────
window.addEventListener('scroll', () => {
  const navbar = document.getElementById('main-navbar');
  if (!navbar) return;
  if (window.scrollY > 20) {
    navbar.classList.add('scrolled');   // يضيف ظل عند التمرير
  } else {
    navbar.classList.remove('scrolled');
  }
}, { passive: true }); // passive لتحسين الأداء

// ── Scroll Reveal (ظهور العناصر عند التمرير) ─────────────────────────────
/**
 * يراقب العناصر ذات الفئة .reveal ويضيف .visible عند ظهورها.
 * يستخدم IntersectionObserver للأداء الأمثل.
 */
function initScrollReveal() {
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          observer.unobserve(entry.target); // يوقف المراقبة بعد الظهور
        }
      });
    },
    { threshold: 0.12 } // يظهر عند رؤية 12% من العنصر
  );

  document.querySelectorAll('.reveal').forEach(el => observer.observe(el));
}

// ── عداد متحرك للأرقام ───────────────────────────────────────────────────
/**
 * يُحرّك الأرقام من صفر إلى قيمتها الحقيقية.
 * @param {HTMLElement} el - العنصر المستهدف
 * @param {number} target - القيمة المستهدفة
 * @param {number} duration - مدة التحريك بالملي ثانية
 */
function animateCounter(el, target, duration = 1500) {
  const start  = performance.now();
  const update = (now) => {
    const elapsed = now - start;
    const progress = Math.min(elapsed / duration, 1);
    // منحنى تباطؤ (Ease Out)
    const eased = 1 - Math.pow(1 - progress, 3);
    el.textContent = Math.round(eased * target).toLocaleString('ar-EG');
    if (progress < 1) requestAnimationFrame(update);
  };
  requestAnimationFrame(update);
}

// ── بناء بطاقة الكورس ────────────────────────────────────────────────────
/**
 * يُنشئ HTML بطاقة كورس واحد.
 * @param {Object} course - كائن الكورس من DB
 * @returns {string} HTML البطاقة
 */
function courseCard(course) {
  const instructor = DB.getInstructor(course.instructorId);
  const roadmap    = DB.getRoadmap(course.roadmapId);
  const progress   = getCourseProgress(course.id);

  return `
    <div class="course-card reveal" onclick="window.location.href='course.html?id=${course.id}'">
      <div class="course-thumb">
        <span class="thumb-icon">${roadmap ? roadmap.icon : '📚'}</span>
        <span class="badge-free">مجاني ✓</span>
        <span class="badge-roadmap">${roadmap ? roadmap.icon + ' ' + roadmap.name : ''}</span>
      </div>
      <div class="course-body">
        <h3 class="course-title">${course.title}</h3>
        <p class="course-desc">${course.description}</p>
        <div class="course-meta">
          <div class="instructor-mini">
            <div class="avatar-sm">${instructor ? instructor.avatar : '?'}</div>
            <span>${instructor ? instructor.name : 'غير محدد'}</span>
          </div>
          <span class="level-badge">${course.level || 'مبتدئ'}</span>
        </div>
        ${STATE.user && progress > 0 ? `
          <div class="progress-bar-wrap">
            <div class="progress-bar" style="width:${progress}%"></div>
          </div>
          <div class="progress-label">${progress}% مكتمل</div>
        ` : ''}
        <div class="course-footer">
          <span>▶ ${course.totalLessons} درس</span>
          <span class="btn-enroll">ابدأ الآن <span>←</span></span>
        </div>
      </div>
    </div>`;
}

// ── Toast الإشعارات ───────────────────────────────────────────────────────
/**
 * يعرض رسالة توست لفترة محددة.
 * @param {string} msg - نص الرسالة
 * @param {number} duration - مدة الظهور بالملي ثانية
 */
function showToast(msg, duration = 3000) {
  let toast = document.getElementById('global-toast');
  if (!toast) {
    // إنشاء عنصر التوست إن لم يكن موجوداً
    toast = document.createElement('div');
    toast.id = 'global-toast';
    toast.className = 'toast';
    document.body.appendChild(toast);
  }
  toast.textContent = msg;
  toast.classList.add('show');
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => toast.classList.remove('show'), duration);
}

// ── تهيئة الصفحة ─────────────────────────────────────────────────────────
/**
 * دالة التهيئة الرئيسية — يجب استدعاؤها في كل صفحة.
 * تحمّل البيانات ثم تستدعي callback الصفحة.
 * @param {Function} pageInit - دالة تهيئة الصفحة المحددة
 */
async function initPage(pageInit) {
  await loadData();       // تحميل data.json أولاً
  await pageInit();       // ثم تهيئة الصفحة
  initScrollReveal();     // تفعيل Scroll Reveal
}
