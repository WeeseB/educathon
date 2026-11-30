import { FR_DICTIONARY_UI } from './frDictionary.ui';
import { FR as FR_PUBLIC_QUIZ } from './fr/public-quiz';
import { FR as FR_LIVE_STUDIO } from './fr/live-studio';
import { FR as FR_REPORTS_ASSESSMENTS } from './fr/reports-assessments';
import { FR as FR_STUDENTS_CREATOR } from './fr/students-creator';

/**
 * English → French UI dictionary (exact visible-text matches).
 * Covers navigation, landing, login, student portal, professor portal shell and live-quiz pages.
 * Untranslated text simply stays in English.
 */
export const FR_DICTIONARY: Record<string, string> = {
  // Navigation
  'Professor Portal': 'Portail Professeur',
  'Student Portal': 'Portail Étudiant',
  'Join Live Quiz': 'Rejoindre le quiz en direct',
  'Primary navigation': 'Navigation principale',
  'Professor Login': 'Connexion Professeur',
  'Student Login': 'Connexion Étudiant',
  'Professor Workspace': 'Espace Professeur',
  'Sign Out': 'Se déconnecter',
  'Sign In': 'Se connecter',
  'Refresh': 'Actualiser',
  'Back to Home': "Retour à l'accueil",

  // Landing
  'Academic Intelligence Layer — Built to Operate Alongside Moodle':
    'Couche d’intelligence académique — conçue pour fonctionner aux côtés de Moodle',
  'Beyond grades.': 'Au-delà des notes.',
  'Understand learning.': 'Comprendre l’apprentissage.',
  'Deterministic outcome math—AI assists extraction & mapping, never fabricates grades.':
    'Calculs d’acquis déterministes — l’IA aide à l’extraction et à l’alignement, sans jamais inventer de notes.',
  'Formal exams stay on paper. Professors retain full academic authority.':
    'Les examens formels restent sur papier. Les professeurs conservent toute leur autorité académique.',
  'Genuine XLSX/CSV roster & exercise-level gradebook templates and reports.':
    'Modèles XLSX/CSV réels pour les listes d’étudiants, le carnet de notes par exercice et les rapports.',
  'Reference Syllabus Demo': 'Démonstration du plan de cours de référence',
  'MGT 440 — Entrepreneurship': 'MGT 440 — Entrepreneuriat',
  'Université La Sagesse • Fall 2026 • Week 10 of 15': 'Université La Sagesse • Automne 2026 • Semaine 10 sur 15',
  'Course Learning Outcome Status': 'État des acquis d’apprentissage du cours',
  'Honest Academic Transparency': 'Transparence académique honnête',
  'One coherent semester workflow for professors and students':
    'Un parcours semestriel cohérent pour professeurs et étudiants',
  'Record exercise-level paper exam marks manually or from Excel. ConceptLens tracks both':
    'Saisissez les notes d’examens papier par exercice, manuellement ou depuis Excel. ConceptLens suit à la fois',
  latest: 'les résultats récents',
  and: 'et',
  cumulative: 'cumulés',
  'achievement so genuine reassessment improvement is never buried by earlier mistakes.':
    'afin qu’une réelle progression lors d’une réévaluation ne soit jamais masquée par des erreurs antérieures.',
  'Constructive student learning gap & progression portal':
    'Portail constructif des lacunes et de la progression des étudiants',
  'Optional live diagnostic quizzes with misconception distractors':
    'Quiz diagnostiques en direct facultatifs avec distracteurs de conceptions erronées',
  'Configurable project rubrics separating group & individual scores':
    'Grilles d’évaluation de projet configurables séparant notes de groupe et individuelles',
  'Interactive Exercise × CLO matrix preventing double counting':
    'Matrice interactive Exercice × AA évitant le double comptage',
  'Academic learning outcome intelligence for professors & students • Operates alongside Moodle':
    'Intelligence des acquis d’apprentissage pour professeurs et étudiants • Fonctionne avec Moodle',

  'Track Course Learning Outcomes across an entire semester, verify paper examination alignment against your official syllabus, pinpoint student learning gaps, and run live diagnostic quizzes—without adding daily administrative overhead.':
    'Suivez les acquis d’apprentissage du cours tout au long du semestre, vérifiez l’alignement des examens papier avec votre plan de cours officiel, identifiez les lacunes des étudiants et lancez des quiz diagnostiques en direct — sans charge administrative quotidienne supplémentaire.',

  // Join / classroom
  "Enter the classroom code from your teacher's screen. No account or email address is required.":
    'Saisissez le code de la classe affiché sur l’écran de votre enseignant. Aucun compte ni adresse e-mail n’est requis.',
  'Classroom Participation': 'Participation en classe',
  'Join a Classroom': 'Rejoindre une classe',
  'Classroom code': 'Code de la classe',
  'Want to test joining right away?': 'Envie d’essayer tout de suite ?',
  'Use DEMO26': 'Utiliser DEMO26',
  'Display name': 'Nom affiché',
  '(optional)': '(facultatif)',
  'Join Classroom': 'Rejoindre la classe',
  'e.g. DEMO26': 'ex. DEMO26',
  'Your first name or leave blank for an alias': 'Votre prénom, ou laissez vide pour un pseudonyme',
  'Connecting to classroom...': 'Connexion à la classe...',
  'Joined as': 'Connecté en tant que',
  'Subject:': 'Matière :',
  'Topic:': 'Thème :',
  'Waiting for your teacher to start the next question...':
    'En attente de la prochaine question de votre enseignant...',
  'Response recorded': 'Réponse enregistrée',
  'Thank you! Your teacher will review the class responses and share the explanation once everyone has finished.':
    'Merci ! Votre enseignant examinera les réponses de la classe et partagera l’explication lorsque tout le monde aura terminé.',
  'Submissions closed': 'Réponses clôturées',
  'Your teacher is reviewing the class responses and will release the explanation shortly.':
    'Votre enseignant examine les réponses de la classe et publiera l’explication sous peu.',
  'Correct answer': 'Bonne réponse',
  'Explanation': 'Explication',
  'Session complete': 'Session terminée',
  'Thank you for participating in': 'Merci d’avoir participé à',
  'Answer choices': 'Choix de réponse',
  'Submit Answer': 'Envoyer la réponse',
  'How confident are you?': 'Quel est votre degré de certitude ?',
  'Not sure': 'Pas sûr',
  'Somewhat sure': 'Plutôt sûr',
  'Very sure': 'Très sûr',
  'Your choice': 'Votre choix',
  'Class Discussion': 'Discussion en classe',

  // Student portal
  'Student Academic Portal': 'Portail académique étudiant',
  'Student ID': 'Numéro étudiant',
  'Password': 'Mot de passe',
  'Joining an impromptu classroom quiz?': 'Vous rejoignez un quiz improvisé en classe ?',
  'Join with Session Code': 'Rejoindre avec le code de session',
  'Synthetic MGT 440 Demonstration Accounts': 'Comptes de démonstration MGT 440 (fictifs)',
  'Synthetic Demo Profile': 'Profil de démonstration fictif',
  'All Courses': 'Tous les cours',
  'Loading courses...': 'Chargement des cours...',
  'CLOs Met': 'AA atteints',
  'Needs Attention': 'À surveiller',
  'Improvements': 'Progrès',
  'Outcome Threshold:': 'Seuil d’acquis :',
  'Released Assessments': 'Évaluations publiées',
  'Areas to Revisit': 'Points à revoir',
  'Verified Improvements': 'Progrès vérifiés',
  'Observed Learning Progression': 'Progression d’apprentissage observée',
  'Marked Absent': 'Marqué absent',
  'Not yet graded': 'Pas encore noté',
  'Professor Feedback:': 'Commentaire du professeur :',
  'Exercise': 'Exercice',
  'Linked CLOs': 'AA liés',
  'Your Mark': 'Votre note',
  'Latest': 'Récent',
  'Cumulative': 'Cumulé',
  'Official Syllabus Wording': 'Formulation officielle du plan de cours',
  'Supporting Released Assessment Evidence': 'Preuves issues des évaluations publiées',
  'Upcoming Scheduled Assessments': 'Évaluations à venir',
  'Join an Impromptu Live Diagnostic Quiz': 'Rejoindre un quiz diagnostique en direct',
  'Join Session': 'Rejoindre la session',
  'Overview': 'Vue d’ensemble',
  'My Results': 'Mes résultats',
  'My Learning Outcomes': 'Mes acquis d’apprentissage',
  'My Learning Gaps': 'Mes lacunes',
  'Course Schedule': 'Calendrier du cours',
  'Insufficient released evidence': 'Preuves publiées insuffisantes',

  // Professor portal shell
  'Initializing Professor Workspace…': 'Initialisation de l’espace professeur…',
  'Professor Academic Workspace': 'Espace académique du professeur',
  'Reference Course Included': 'Cours de référence inclus',
  'Open Student Portal →': 'Ouvrir le portail étudiant →',
  'Active Course': 'Cours actif',
  'New': 'Nouveau',
  'Appearance & Interface Language': 'Apparence et langue de l’interface',
  'Institutional LMS Coexistence & Privacy': 'Coexistence avec le LMS institutionnel et confidentialité',
  'Professor Overview': 'Vue d’ensemble du professeur',
  'Create New Course': 'Créer un nouveau cours',
  'Open Course Workspace': 'Ouvrir l’espace du cours',
  'Course Report': 'Rapport du cours',
  'Active Students': 'Étudiants actifs',
  'CLOs With Evidence': 'AA avec preuves',
  'Reassessment Progress': 'Progrès en réévaluation',
  'Measurable cohort improvement observed': 'Amélioration mesurable de la cohorte observée',
  'Learning Outcomes Snapshot': 'Aperçu des acquis d’apprentissage',
  'Full Outcome Dashboard →': 'Tableau de bord complet des acquis →',
  'Review Syllabus Warnings →': 'Voir les alertes du plan de cours →',
  'Quick Academic Actions': 'Actions académiques rapides',
  'Upload Exam / Enter Exercise Grades': 'Téléverser un examen / saisir les notes par exercice',
  'Run Live Formative Diagnostic Quiz': 'Lancer un quiz diagnostique formatif en direct',
  'Generate Visual Course Report': 'Générer le rapport visuel du cours',
  'Recent Course Audit Log': 'Journal d’audit récent du cours',
  'Open Live Diagnostic Quiz Studio': 'Ouvrir le studio de quiz diagnostiques',
  'Open Live Quiz Studio': 'Ouvrir le studio de quiz',
  'Projector View →': 'Vue projecteur →',
  'My Courses': 'Mes cours',
  'Students': 'Étudiants',
  'Assessments': 'Évaluations',
  'Live Quizzes': 'Quiz en direct',
  'Learning Outcomes': 'Acquis d’apprentissage',
  'Reports': 'Rapports',
  'Syllabus': 'Plan de cours',
  'Teaching Progress': 'Progression de l’enseignement',
  'Settings & Brand Kit': 'Paramètres et identité visuelle',
  'Launch MGT 440 Demonstration Course (1-Click)': 'Lancer le cours de démonstration MGT 440 (1 clic)',
  'Or sign in with Demonstration Professor credentials':
    'Ou se connecter avec les identifiants du professeur de démonstration',
  'Below target': 'Sous la cible',
  'Cumulative target met': 'Cible cumulée atteinte',
  'Target met on latest assessment': 'Cible atteinte à la dernière évaluation',
  'Exercise Gradebook': 'Carnet de notes par exercice',
  'Project Rubric': 'Grille de projet',
  'Save Grades': 'Enregistrer les notes',
  'Excel Template': 'Modèle Excel',
  'Export Excel (.xlsx)': 'Exporter Excel (.xlsx)',
  'Print / Save PDF': 'Imprimer / Enregistrer en PDF',
};

// Strings rendered through t() in the redesigned screens.
Object.assign(FR_DICTIONARY, FR_PUBLIC_QUIZ, FR_LIVE_STUDIO, FR_REPORTS_ASSESSMENTS, FR_STUDENTS_CREATOR, FR_DICTIONARY_UI);
