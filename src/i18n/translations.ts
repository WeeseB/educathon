import { useCallback } from 'react';
import { useApp, type AppLocale } from '../context/AppContext';
import { FR_DICTIONARY } from './frDictionary';

export const SUPPORTED_LOCALES: ReadonlyArray<{
  code: AppLocale;
  shortLabel: string;
  nativeLabel: string;
}> = [
  { code: 'en', shortLabel: 'EN', nativeLabel: 'English' },
  { code: 'fr', shortLabel: 'FR', nativeLabel: 'Français' },
  { code: 'ar', shortLabel: 'عربي', nativeLabel: 'العربية' },
] as const;

const TRANSLATIONS = {
  // Navigation & Global Chrome
  'nav.primary': {
    en: 'Primary navigation',
    fr: 'Navigation principale',
    ar: 'التنقل الرئيسي',
  },
  'nav.educatorPortal': {
    en: 'Educator Portal',
    fr: 'Portail Enseignant',
    ar: 'بوابة المعلّم والأستاذ',
  },
  'nav.studentPortal': {
    en: 'Student Portal',
    fr: 'Portail Étudiant',
    ar: 'بوابة الطالب',
  },
  'nav.parentPortal': {
    en: 'Parent Portal',
    fr: 'Portail Parents',
    ar: 'بوابة أولياء الأمور',
  },
  'nav.liveQuiz': {
    en: 'Live Quiz',
    fr: 'Quiz en direct',
    ar: 'اختبار مباشر',
  },
  'nav.adminConsole': {
    en: 'Institution Console',
    fr: 'Console Établissement',
    ar: 'إدارة المؤسسة',
  },
  'nav.educatorSignIn': {
    en: 'Educator Sign In',
    fr: 'Connexion Enseignant',
    ar: 'دخول الكادر التعليمي',
  },
  'nav.signOut': {
    en: 'Sign Out',
    fr: 'Déconnexion',
    ar: 'تسجيل الخروج',
  },
  'nav.language': {
    en: 'Interface language',
    fr: 'Langue de l’interface',
    ar: 'لغة الواجهة',
  },
  'nav.toggleThemeLight': {
    en: 'Switch to light theme',
    fr: 'Passer au thème clair',
    ar: 'التبديل إلى الوضع الفاتح',
  },
  'nav.toggleThemeDark': {
    en: 'Switch to dark theme',
    fr: 'Passer au thème sombre',
    ar: 'التبديل إلى الوضع الداكن',
  },
  'nav.themeLight': {
    en: 'Light Mode',
    fr: 'Mode clair',
    ar: 'الوضع الفاتح',
  },
  'nav.themeDark': {
    en: 'Dark Mode',
    fr: 'Mode sombre',
    ar: 'الوضع الداكن',
  },
  'nav.openMenu': {
    en: 'Open navigation menu',
    fr: 'Ouvrir le menu de navigation',
    ar: 'فتح قائمة التنقل',
  },
  'nav.closeMenu': {
    en: 'Close navigation menu',
    fr: 'Fermer le menu de navigation',
    ar: 'إغلاق قائمة التنقل',
  },
  'role.platform_admin': {
    en: 'Platform Owner',
    fr: 'Administrateur Plateforme',
    ar: 'مدير المنصة',
  },
  'role.institution_admin': {
    en: 'IT Admin',
    fr: 'Admin IT',
    ar: 'مسؤول تقنية المعلومات',
  },
  'role.academic_dean': {
    en: 'Academic Leadership',
    fr: 'Direction Académique',
    ar: 'القيادة الأكاديمية',
  },
  'role.professor': {
    en: 'Educator',
    fr: 'Enseignant',
    ar: 'معلّم / أستاذ',
  },
  'role.student': {
    en: 'Student',
    fr: 'Étudiant / Élève',
    ar: 'طالب',
  },
  'role.parent': {
    en: 'Parent / Guardian',
    fr: 'Parent / Tuteur',
    ar: 'ولي أمر',
  },

  // Landing Page — Universities & K-12 Schools
  'landing.badge': {
    en: 'Academic & Classroom Intelligence — Works Alongside Moodle, Canvas, Google Classroom, or Standalone',
    fr: 'Intelligence académique et scolaire — Compatible Moodle, Canvas, Google Classroom ou autonome',
    ar: 'ذكاء أكاديمي وتربوي للمدارس والجامعات — يعمل بجانب Moodle وCanvas وGoogle Classroom أو بشكل مستقل',
  },
  'landing.heroTitle1': {
    en: 'Beyond grades.',
    fr: 'Au-delà des notes.',
    ar: 'أبعد من مجرّد الدرجات.',
  },
  'landing.heroTitle2': {
    en: 'Understand learning.',
    fr: 'Comprendre l’apprentissage.',
    ar: 'افهم مسار التعلّم الحقيقي.',
  },
  'landing.heroDesc': {
    en: 'Designed for both Universities and K-12 Schools. Align paper exams, homework, and rubrics to Course Learning Outcomes or curriculum standards, pinpoint student learning gaps, engage families, and run live diagnostic quizzes—without daily administrative friction.',
    fr: 'Conçu pour les Universités et les Écoles (K-12). Alignez examens papier, devoirs et grilles sur vos acquis de cours ou objectifs du programme, identifiez les lacunes, informez les familles et animez des quiz diagnostiques en direct.',
    ar: 'مصمّم للجامعات والمدارس (K-12) على حدّ سواء. اربط الاختبارات الورقية والواجبات وسلالم التقييم بمخرجات التعلّم أو معايير المنهج، واكتشف فجوات الفهم لدى الطلاب، وأشرك أولياء الأمور، وأطلق اختبارات تشخيصية مباشرة بسهولة.',
  },
  'landing.ctaEducator': {
    en: 'Educator Portal',
    fr: 'Portail Enseignant',
    ar: 'بوابة المعلّم والأستاذ',
  },
  'landing.ctaStudent': {
    en: 'Student Portal',
    fr: 'Portail Étudiant',
    ar: 'بوابة الطالب',
  },
  'landing.ctaParent': {
    en: 'Parent & Family Portal',
    fr: 'Portail Parents',
    ar: 'بوابة أولياء الأمور',
  },
  'landing.ctaLiveQuiz': {
    en: 'Join Live Quiz',
    fr: 'Rejoindre un quiz en direct',
    ar: 'انضم لاختبار مباشر',
  },
  'landing.trust1': {
    en: 'Deterministic outcome math—AI assists extraction & mapping, never fabricates grades.',
    fr: 'Calculs déterministes — l’IA aide à l’extraction et à l’alignement, sans jamais inventer de notes.',
    ar: 'حسابات دقيقة وحتمية للمخرجات — يساعد الذكاء الاصطناعي في الاستخراج والمواءمة دون اختلاق أي درجات.',
  },
  'landing.trust2': {
    en: 'Formal tests & exams stay on paper. Professors & teachers retain full academic authority.',
    fr: 'Les examens formels restent sur papier. Professeurs et enseignants gardent toute leur autorité.',
    ar: 'الاختبارات الرسمية تبقى ورقية، ويحتفظ الأساتذة والمعلّمون بكامل الصلاحية الأكاديمية.',
  },
  'landing.trust3': {
    en: 'Genuine XLSX/CSV roster & exercise-level gradebooks, family progress views, and PDF reports.',
    fr: 'Modèles XLSX/CSV réels, carnets de notes par exercice, suivi familial et rapports PDF.',
    ar: 'قوالب وتقارير Excel/CSV حقيقية على مستوى كل سؤال، مع متابعة للأسر وتقارير PDF واضحة.',
  },
  'landing.previewEyebrow': {
    en: 'University & School Outcome Intelligence',
    fr: 'Suivi des acquis — Université & École',
    ar: 'مؤشرات الإتقان للجامعات والمدارس',
  },
  'landing.previewTitle': {
    en: 'Learning Outcome & Objective Tracker',
    fr: 'Suivi des acquis et objectifs pédagogiques',
    ar: 'متابعة مخرجات التعلّم والأهداف الدراسية',
  },
  'landing.previewSubtitle': {
    en: 'Continuous Mastery, Reassessment Gains & Coverage',
    fr: 'Maîtrise continue, progrès en réévaluation et couverture',
    ar: 'قياس مستمر للإتقان والتحسّن وتغطية المنهج',
  },
  'landing.honestTitle': {
    en: 'Honest Pedagogical Transparency',
    fr: 'Transparence pédagogique honnête',
    ar: 'شفافية تربوية وأكاديمية صادقة',
  },
  'landing.honestDesc': {
    en: 'Unassessed objectives are never misrepresented as 0%, and improvement on reassessments is highlighted alongside cumulative mastery.',
    fr: 'Les objectifs non évalués ne sont jamais affichés comme 0 %, et les progrès en réévaluation sont mis en valeur.',
    ar: 'لا يتم احتساب المهارات غير المقيَّمة كصفر بالمئة أبداً، ويبرز التحسّن الفعلي في إعادة التقييم بوضوح.',
  },
  'landing.audiencesTitle': {
    en: 'Built for Every Pillar of Universities & K-12 Schools',
    fr: 'Conçu pour chaque acteur des Universités et des Écoles',
    ar: 'منظومة متكاملة للجامعات والمدارس بجميع أطرافها',
  },
  'landing.audiencesSubtitle': {
    en: 'Adaptable terminology, privacy controls, and academic workflows tailored automatically to higher education faculties and K-12 classrooms.',
    fr: 'Terminologie adaptable, confidentialité des mineurs et flux pédagogiques adaptés à l’enseignement supérieur comme au scolaire.',
    ar: 'مصطلحات مرنة وضوابط خصوصية ومسارات عمل تتكيّف تلقائياً مع الكليات الجامعية والفصول المدرسية.',
  },
  'landing.aud1Title': {
    en: 'Professors & Classroom Teachers',
    fr: 'Professeurs & Enseignants',
    ar: 'الأساتذة والمعلّمون',
  },
  'landing.aud1Desc': {
    en: 'Import university CLO/PLO syllabi or K-12 curriculum plans, map paper exam exercises and rubrics, record grades via Excel, and launch live misconception quizzes.',
    fr: 'Importez vos plans de cours (AA/PLO) ou programmes scolaires, alignez vos contrôles papier et grilles, et lancez des quiz diagnostiques en direct.',
    ar: 'استورد توصيف المقررات الجامعية أو الخطط الفصلية المدرسية، واربط أسئلة الاختبارات الورقية وسلالم التقييم، وأطلق اختبارات تشخيصية فورية.',
  },
  'landing.aud2Title': {
    en: 'Students & Families',
    fr: 'Étudiants, Élèves & Familles',
    ar: 'الطلاب وأولياء الأمور',
  },
  'landing.aud2Desc': {
    en: 'Students inspect released exercise feedback and targeted study chapters, while K-12 parents & guardians get a warm, read-only portal to support learning at home.',
    fr: 'Les élèves consultent leurs résultats publiés et chapitres à réviser, et les parents disposent d’un portail dédié en lecture seule.',
    ar: 'يطّلع الطلاب على نتائجهم وملاحظات المعلّم والفصول المقترح مراجعتها، مع بوابة قراءة مخصّصة ودافئة لأولياء الأمور لمتابعة أبنائهم.',
  },
  'landing.aud3Title': {
    en: 'Institutional Leadership & IT',
    fr: 'Direction Académique & Équipes IT',
    ar: 'القيادة التربوية وإدارة تقنية المعلومات',
  },
  'landing.aud3Desc': {
    en: 'Deans, Principals, Coordinators, and IT Admins oversee outcome compliance, co-teaching handovers, bulk CSV credentialing, Google SSO, and GDPR/FERPA data governance.',
    fr: 'Doyens, Chefs d’établissement et équipes IT pilotent la conformité, la co-intervention, l’import CSV en masse, Google SSO et la conformité RGPD.',
    ar: 'يتابع العمداء ومديرو المدارس ومسؤولو التقنية نسب الإنجاز، والتدريس المشترك، والاستيراد الجماعي للحسابات، وخصوصية البيانات.',
  },
  'landing.workflowTitle': {
    en: 'Three foundational capabilities across the academic year',
    fr: 'Trois capacités clés tout au long de l’année académique',
    ar: 'ثلاث ركائز أساسية طوال العام الدراسي',
  },
  'landing.workflowSubtitle': {
    en: 'Turn everyday syllabi, curriculum plans, paper assessments, project rubrics, and formative quizzes into clear learning evidence.',
    fr: 'Transformez plans de cours, programmes, examens papier, grilles et quiz en preuves d’apprentissage claires.',
    ar: 'حوّل الخطط الدراسية والاختبارات الورقية والمشاريع والاختبارات القصيرة إلى أدلة تعلّم واضحة وقابلة للقياس.',
  },
  'landing.footerTagline': {
    en: 'Outcome & Classroom Intelligence for Universities & K-12 Schools • Operates alongside Moodle, Canvas & Google Classroom',
    fr: 'Intelligence pédagogique pour Universités & Écoles • Compatible Moodle, Canvas & Google Classroom',
    ar: 'ذكاء مخرجات التعلّم للجامعات والمدارس • يتكامل مع Moodle وCanvas وGoogle Classroom',
  },

  // Staff Auth Cards
  'auth.educatorHeading': {
    en: 'Educator & Institution Sign-In',
    fr: 'Connexion Enseignant & Établissement',
    ar: 'تسجيل دخول الكادر التعليمي والإداري',
  },
  'auth.emailLabel': {
    en: 'Institutional Email',
    fr: 'E-mail institutionnel',
    ar: 'البريد الإلكتروني المؤسسي',
  },
  'auth.emailPlaceholder': {
    en: 'educator@institution.edu',
    fr: 'enseignant@etablissement.edu',
    ar: 'educator@institution.edu',
  },
  'auth.passwordLabel': {
    en: 'Password',
    fr: 'Mot de passe',
    ar: 'كلمة المرور',
  },
  'auth.passwordPlaceholder': {
    en: 'Enter institutional password',
    fr: 'Saisissez votre mot de passe',
    ar: 'أدخل كلمة المرور المؤسسية',
  },
  'auth.signInBtn': {
    en: 'Sign In with Institutional Account',
    fr: 'Se connecter avec le compte institutionnel',
    ar: 'تسجيل الدخول بالحساب المؤسسي',
  },
  'auth.signingIn': {
    en: 'Signing in…',
    fr: 'Connexion en cours…',
    ar: 'جارٍ تسجيل الدخول…',
  },
  'auth.orGoogleSso': {
    en: 'or authorized school / university Google SSO',
    fr: 'ou Google SSO scolaire / universitaire autorisé',
    ar: 'أو عبر حساب Google المؤسسي المعتمد',
  },
  'auth.googleBtn': {
    en: 'Continue with Provisioned Google Account',
    fr: 'Continuer avec un compte Google autorisé',
    ar: 'المتابعة بحساب Google المؤسسي',
  },
  'auth.provisionedNote': {
    en: 'Educator, leadership, and faculty accounts are provisioned by your school or university IT administrator. Self-registration is disabled.',
    fr: 'Les comptes enseignants et direction sont créés par l’administrateur IT de votre école ou université. L’auto-inscription est désactivée.',
    ar: 'يتم إنشاء حسابات المعلّمين والأساتذة والقيادات حصرياً عبر مسؤول تقنية المعلومات في مدرستك أو جامعتك.',
  },
  'auth.forgotPassword': {
    en: 'Forgot your password? Contact your school or university IT administrator to issue a temporary reset.',
    fr: 'Mot de passe oublié ? Contactez l’administrateur IT de votre école ou université pour une réinitialisation.',
    ar: 'هل نسيت كلمة المرور؟ تواصل مع مسؤول تقنية المعلومات في مدرستك أو جامعتك لإصدار كلمة مرور مؤقتة.',
  },
  'auth.showPassword': {
    en: 'Show password',
    fr: 'Afficher le mot de passe',
    ar: 'إظهار كلمة المرور',
  },
  'auth.hidePassword': {
    en: 'Hide password',
    fr: 'Masquer le mot de passe',
    ar: 'إخفاء كلمة المرور',
  },
  'auth.setPersonalPwTitle': {
    en: 'Set Your Personal Password',
    fr: 'Définir votre mot de passe personnel',
    ar: 'تعيين كلمة المرور الشخصية',
  },
  'auth.tempPwLabel': {
    en: 'Temporary Password',
    fr: 'Mot de passe temporaire',
    ar: 'كلمة المرور المؤقتة',
  },
  'auth.newPwLabel': {
    en: 'New Personal Password',
    fr: 'Nouveau mot de passe personnel',
    ar: 'كلمة المرور الشخصية الجديدة',
  },
  'auth.confirmPwLabel': {
    en: 'Confirm New Password',
    fr: 'Confirmer le nouveau mot de passe',
    ar: 'تأكيد كلمة المرور الجديدة',
  },
  'auth.savePwBtn': {
    en: 'Save Password & Continue',
    fr: 'Enregistrer et continuer',
    ar: 'حفظ كلمة المرور والمتابعة',
  },
  'auth.pwStrengthWeak': {
    en: 'Needs at least 8 characters with letters & numbers',
    fr: 'Au moins 8 caractères avec lettres et chiffres requis',
    ar: 'يجب أن تتكوّن من 8 أحرف على الأقل وتجمع بين حروف وأرقام',
  },
  'auth.pwStrengthGood': {
    en: 'Meets institutional password requirements',
    fr: 'Conforme aux exigences de sécurité',
    ar: 'تستوفي متطلبات الأمان المؤسسية',
  },
  'auth.pwStrengthStrong': {
    en: 'Strong password',
    fr: 'Mot de passe robuste',
    ar: 'كلمة مرور قوية',
  },

  // Student Portal
  'student.portalTitleUni': {
    en: 'Student Academic Portal',
    fr: 'Portail Académique Étudiant',
    ar: 'البوابة الأكاديمية للطالب',
  },
  'student.portalTitleSchool': {
    en: 'Student Learning Portal',
    fr: 'Portail Élève',
    ar: 'بوابة التعلّم للطالب',
  },
  'student.selectInstitution': {
    en: 'University or School',
    fr: 'Université ou École',
    ar: 'الجامعة أو المدرسة',
  },
  'student.signInBtn': {
    en: 'Sign In to Student Portal',
    fr: 'Se connecter au portail étudiant',
    ar: 'تسجيل الدخول إلى بوابة الطالب',
  },
  'student.googleSignIn': {
    en: 'Sign in with School / University Google Account',
    fr: 'Se connecter avec Google (École / Université)',
    ar: 'تسجيل الدخول بحساب Google المدرسي أو الجامعي',
  },

  // Parent & Guardian Portal
  'parent.portalTitle': {
    en: 'Parent & Guardian Portal',
    fr: 'Portail Parents & Tuteurs',
    ar: 'بوابة أولياء الأمور',
  },
  'parent.portalSubtitle': {
    en: 'A clear, supportive read-only view of your child’s released assessment results, teacher comments, learning strengths, and upcoming class dates.',
    fr: 'Un espace clair et bienveillant en lecture seule pour suivre les résultats publiés, les commentaires des enseignants, les points forts et le calendrier de votre enfant.',
    ar: 'نافذة واضحة وداعمة للاطّلاع على نتائج التقييمات المنشورة، وملاحظات المعلّمين، ونقاط القوة ومجالات المراجعة والمواعيد القادمة لأبنائكم.',
  },
  'parent.accessCodeLabel': {
    en: 'Guardian Access Code',
    fr: 'Code d’accès parent / tuteur',
    ar: 'رمز دخول ولي الأمر',
  },
  'parent.passcodeLabel': {
    en: 'Passcode',
    fr: 'Code secret',
    ar: 'الرمز السري',
  },
  'parent.signInBtn': {
    en: 'Open Family Progress View',
    fr: 'Ouvrir le suivi familial',
    ar: 'فتح متابعة تقدّم الطالب',
  },

  // Admin Console
  'admin.analyticsTab': {
    en: 'Outcomes & Compliance',
    fr: 'Acquis & Conformité',
    ar: 'المخرجات والامتثال الأكاديمي',
  },
  'admin.coursesTab': {
    en: 'Courses & Continuity',
    fr: 'Cours & Continuité',
    ar: 'المقررات واستمرارية التدريس',
  },
  'admin.classesTab': {
    en: 'Classes & Continuity',
    fr: 'Classes & Continuité',
    ar: 'الفصول واستمرارية التدريس',
  },
  'admin.studentsTab': {
    en: 'Student Directory',
    fr: 'Répertoire Étudiants / Élèves',
    ar: 'دليل الطلاب',
  },
  'admin.itAdminsTab': {
    en: 'IT Administrators',
    fr: 'Administrateurs IT',
    ar: 'مسؤولو تقنية المعلومات',
  },
  'admin.tenantsTab': {
    en: 'Institution Tenants',
    fr: 'Établissements',
    ar: 'المؤسسات التعليمية',
  },
  'admin.auditTab': {
    en: 'Security Audit Log',
    fr: 'Journal d’audit de sécurité',
    ar: 'سجل التدقيق الأمني',
  },
} as const;

export type TranslationKey = keyof typeof TRANSLATIONS;

const AR_STATIC_DICTIONARY: Record<string, string> = {
  'Educator Portal': 'بوابة المعلّم والأستاذ',
  'Professor Portal': 'بوابة الأستاذ',
  'Student Portal': 'بوابة الطالب',
  'Parent Portal': 'بوابة أولياء الأمور',
  'Join Live Quiz': 'انضم لاختبار مباشر',
  'Live Quiz': 'اختبار مباشر',
  'Institution Console': 'إدارة المؤسسة',
  'IT Admin Console': 'إدارة تقنية المعلومات',
  'Sign Out': 'تسجيل الخروج',
  'Sign In': 'تسجيل الدخول',
  Refresh: 'تحديث',
  Overview: 'نظرة عامة',
  'My Results': 'نتائجي',
  'My Learning Outcomes': 'مخرجات التعلّم الخاصة بي',
  'Skills & Learning Goals': 'المهارات وأهداف التعلّم',
  'My Learning Gaps': 'جوانب تحتاج إلى مراجعة',
  'Areas to Practice': 'موضوعات للمراجعة والتدريب',
  'Course Schedule': 'الجدول الدراسي',
  'Class Schedule': 'جدول الحصص والوحدات',
  'All Courses': 'جميع المقررات',
  'All Classes': 'جميع الفصول',
  Latest: 'الأحدث',
  Cumulative: 'التراكمي',
  'Marked Absent': 'غائب',
  'Not yet graded': 'لم يُصحَّح بعد',
  Cancel: 'إلغاء',
  Save: 'حفظ',
  Close: 'إغلاق',
};

const EXTRA_FR_STATIC_DICTIONARY: Record<string, string> = {
  'Educator Portal': 'Portail Enseignant',
  'Parent Portal': 'Portail Parents',
  'Institution Console': 'Console Établissement',
  'IT Admin Console': 'Console Admin IT',
  'Skills & Learning Goals': 'Compétences & Objectifs',
  'Areas to Practice': 'Points à retravailler',
  'Class Schedule': 'Calendrier de la classe',
  'All Classes': 'Toutes les classes',
  Cancel: 'Annuler',
  Save: 'Enregistrer',
  Close: 'Fermer',
};

export function translateStaticLabel(text: string, locale: AppLocale): string {
  if (locale === 'en' || !text) return text;
  const trimmed = text.trim();
  if (!trimmed) return text;
  if (locale === 'fr') {
    return EXTRA_FR_STATIC_DICTIONARY[trimmed] || FR_DICTIONARY[trimmed] || text;
  }
  if (locale === 'ar') {
    return AR_STATIC_DICTIONARY[trimmed] || text;
  }
  return text;
}

export function useI18n() {
  const { locale, setLocale } = useApp();

  const t = useCallback(
    (key: TranslationKey, vars?: Record<string, string | number>): string => {
      const entry = TRANSLATIONS[key];
      let raw: string = entry ? entry[locale] || entry.en : key;
      if (vars) {
        for (const [k, v] of Object.entries(vars)) {
          raw = raw.replaceAll(`{${k}}`, String(v));
        }
      }
      return raw;
    },
    [locale]
  );

  const tl = useCallback(
    (text: string): string => translateStaticLabel(text, locale),
    [locale]
  );

  const dir: 'ltr' | 'rtl' = locale === 'ar' ? 'rtl' : 'ltr';
  const isRtl = locale === 'ar';

  return {
    locale,
    setLocale,
    t,
    tl,
    dir,
    isRtl,
  };
}
