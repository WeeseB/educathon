import type {
  ClassroomParticipant,
  DiagnosticQuestion,
  InterventionRecord,
  MisconceptionDefinition,
  StudentResponse,
} from '../types/domain';

export const BUILTIN_MISCONCEPTIONS: Record<string, MisconceptionDefinition> = {
  'MATH.ORDER_OF_OPERATIONS.LEFT_TO_RIGHT': {
    id: 'MATH.ORDER_OF_OPERATIONS.LEFT_TO_RIGHT',
    subject: 'Mathematics',
    topic: 'Order of Operations',
    learningObjective: 'Evaluate arithmetic expressions applying multiplication precedence before addition.',
    title: 'Left-to-right evaluation without operator precedence',
    description:
      'Evaluating arithmetic expressions strictly from left to right rather than performing multiplication and division prior to addition and subtraction.',
    exampleReasoningError: 'Computing 8 + 4 × 2 as (8 + 4) × 2 = 24 instead of 8 + (4 × 2) = 16.',
    possibleIntervention:
      'Model grouping multiplication terms visually with parentheses and contrast equivalent word problems (e.g., an $8 base fee plus 4 items at $2 each).',
    verificationStrategy:
      'Administer a parallel expression with different operands where addition precedes multiplication (e.g., 10 + 5 × 3) and inspect whether students isolate the product first.',
  },
  'MATH.ORDER_OF_OPERATIONS.ADD_ALL_OPERANDS': {
    id: 'MATH.ORDER_OF_OPERATIONS.ADD_ALL_OPERANDS',
    subject: 'Mathematics',
    topic: 'Order of Operations',
    learningObjective: 'Evaluate arithmetic expressions applying multiplication precedence before addition.',
    title: 'Treating multiplication as addition',
    description: 'Combining all numbers additively while overlooking the multiplication operator.',
    exampleReasoningError: 'Computing 8 + 4 × 2 as 8 + 4 + 2 = 14.',
    possibleIntervention:
      'Highlight operator symbols before calculating and have students circle multiplication pairs prior to combining terms.',
    verificationStrategy:
      'Ask students to identify which operation executes first before computing a fresh numeric expression.',
  },
  'MATH.FRACTIONS.ADD_DENOMINATORS': {
    id: 'MATH.FRACTIONS.ADD_DENOMINATORS',
    subject: 'Mathematics',
    topic: 'Fractions',
    learningObjective: 'Add fractions with unlike denominators using equivalent fractions.',
    title: 'Adding numerators and denominators separately',
    description:
      'Treating the numerator and denominator as independent whole numbers and adding across both rows.',
    exampleReasoningError: 'Computing 1/2 + 1/3 as (1+1)/(2+3) = 2/5 instead of 5/6.',
    possibleIntervention:
      'Use area models or fraction strips to show that 1/2 + 1/3 must exceed 1/2, whereas 2/5 is smaller than 1/2, then build common sixths together.',
    verificationStrategy:
      'Present a new pair of unit fractions with unlike denominators (e.g., 1/4 + 1/3) and ask students to estimate whether the sum is greater than 1/2.',
  },
  'MATH.FRACTIONS.KEEP_LARGER_DENOMINATOR': {
    id: 'MATH.FRACTIONS.KEEP_LARGER_DENOMINATOR',
    subject: 'Mathematics',
    topic: 'Fractions',
    learningObjective: 'Add fractions with unlike denominators using equivalent fractions.',
    title: 'Adding numerators while keeping one unscaled denominator',
    description:
      'Adding numerators directly and retaining one of the original denominators without scaling to a common denominator.',
    exampleReasoningError: 'Computing 1/2 + 1/3 as 2/3.',
    possibleIntervention:
      'Demonstrate why parts of different sizes cannot be counted together until subdivided into equal-sized partitions.',
    verificationStrategy:
      'Check student reasoning on a fresh pair of fractions whose denominators share no common factor.',
  },
  'MATH.ALGEBRA.DISTRIBUTION_OMISSION': {
    id: 'MATH.ALGEBRA.DISTRIBUTION_OMISSION',
    subject: 'Mathematics',
    topic: 'Basic Algebra',
    learningObjective: 'Apply the distributive property accurately when solving linear equations.',
    title: 'Distributing factor only to the first term inside parentheses',
    description:
      'Multiplying the coefficient outside parentheses by the variable term while leaving the constant term unchanged.',
    exampleReasoningError: 'Expanding 3(x + 2) as 3x + 2 instead of 3x + 6.',
    possibleIntervention:
      'Represent 3(x + 2) as three groups of (x + 2) using algebra tiles or an area rectangle to make both products visible.',
    verificationStrategy:
      'Administer a fresh linear equation requiring distribution (e.g., 4(x + 3) = 20) and inspect the constant term.',
  },
  'PHYSICS.NEWTONIAN_MECHANICS.MOTION_REQUIRES_NET_FORCE': {
    id: 'PHYSICS.NEWTONIAN_MECHANICS.MOTION_REQUIRES_NET_FORCE',
    subject: 'Physics',
    topic: "Newton's Laws of Motion",
    learningObjective: "Apply Newton's first law to distinguish constant velocity from acceleration.",
    title: 'Impetus belief: constant motion requires a continuous net force',
    description:
      'Assuming that an object moving at constant velocity must experience an unbalanced net force acting in the direction of motion.',
    exampleReasoningError:
      'Stating that a puck gliding at constant velocity across frictionless ice has a forward net force keeping it moving.',
    possibleIntervention:
      "Contrast everyday friction-filled motion with low-friction air-track demonstrations, explicitly separating velocity (direction of travel) from acceleration (caused by net force).",
    verificationStrategy:
      'Present a spacecraft coasting at constant velocity in deep space with engines off and ask what net force acts on it.',
  },
  'PHYSICS.NEWTONIAN_MECHANICS.LARGER_MASS_EXERTS_MORE_FORCE': {
    id: 'PHYSICS.NEWTONIAN_MECHANICS.LARGER_MASS_EXERTS_MORE_FORCE',
    subject: 'Physics',
    topic: "Newton's Laws of Motion",
    learningObjective: "Apply Newton's third law to identify equal and opposite interaction forces.",
    title: 'Confusing mass or acceleration with interaction force magnitude',
    description:
      'Believing that the heavier or faster object exerts a larger force during a collision than the lighter object exerts back.',
    exampleReasoningError:
      'Claiming a heavy truck exerts a greater force on a small car than the small car exerts on the truck during impact.',
    possibleIntervention:
      'Use paired spring scales or dual force sensors colliding to show identical force readings regardless of differing masses, then connect differing damage/acceleration to F = ma.',
    verificationStrategy:
      'Ask students to compare the force Earth exerts on a falling apple with the force the apple exerts on Earth.',
  },
  'CHEMISTRY.CONSERVATION_OF_MASS.GAS_HAS_NO_MASS': {
    id: 'CHEMISTRY.CONSERVATION_OF_MASS.GAS_HAS_NO_MASS',
    subject: 'Chemistry',
    topic: 'Conservation of Mass',
    learningObjective: 'Explain conservation of total mass in closed chemical systems including gaseous products.',
    title: 'Treating gaseous products as weightless or lost from a sealed system',
    description:
      'Assuming that when a solid or liquid reacts to form a gas inside a sealed container, total mass decreases because gas seems lighter or invisible.',
    exampleReasoningError:
      'Predicting that a sealed flask containing vinegar and baking soda becomes lighter after bubbles form.',
    possibleIntervention:
      'Perform or show a mass-balance closed-flask reaction before and after effervescence, emphasizing particle counting: every atom remains trapped inside the sealed vessel.',
    verificationStrategy:
      'Ask students to predict total mass when dry ice sublimates inside a sealed rigid container placed on a digital scale.',
  },
  'CHEMISTRY.CONSERVATION_OF_MASS.NEW_SUBSTANCE_ADDS_MASS': {
    id: 'CHEMISTRY.CONSERVATION_OF_MASS.NEW_SUBSTANCE_ADDS_MASS',
    subject: 'Chemistry',
    topic: 'Conservation of Mass',
    learningObjective: 'Explain conservation of total mass in closed chemical systems including gaseous products.',
    title: 'Assuming visible volume expansion or precipitate formation creates extra mass',
    description:
      'Interpreting an expanding gas, foam, or newly formed solid precipitate in a closed container as newly created mass.',
    exampleReasoningError:
      'Predicting that total mass increases in a sealed vessel when two clear liquids form a dense solid precipitate.',
    possibleIntervention:
      'Distinguish density and volume changes from atom count using particle diagrams of reactants rearranging into products.',
    verificationStrategy:
      'Ask what happens to total mass when two aqueous solutions form a solid precipitate inside a capped bottle.',
  },
};

export const BUILTIN_QUESTIONS: DiagnosticQuestion[] = [
  // --- MATHEMATICS: ORDER OF OPERATIONS ---
  {
    id: 'q-math-ops-1',
    version: 1,
    ownerId: 'builtin',
    subject: 'Mathematics',
    topic: 'Order of Operations',
    educationalLevel: 'Middle school',
    learningObjective: 'Evaluate arithmetic expressions applying multiplication precedence before addition.',
    text: 'Evaluate the expression: $8 + 4 \\times 2$',
    questionType: 'misconception_focused',
    difficulty: 'introductory',
    correctOptionId: 'opt-a',
    explanation:
      'Multiplication takes precedence over addition. Compute $4 \\times 2 = 8$ first, then add $8 + 8 = 16$.',
    targetedMisconceptionIds: [
      'MATH.ORDER_OF_OPERATIONS.LEFT_TO_RIGHT',
      'MATH.ORDER_OF_OPERATIONS.ADD_ALL_OPERANDS',
    ],
    approved: true,
    sourceType: 'builtin',
    createdAt: '2026-01-15T09:00:00.000Z',
    updatedAt: '2026-01-15T09:00:00.000Z',
    options: [
      {
        id: 'opt-a',
        text: '16',
        isCorrect: true,
        diagnosticStatus: 'correct',
        misconceptionId: null,
        reasoningPathway: 'Evaluated multiplication first: $8 + (4 \\times 2) = 8 + 8 = 16$.',
        diagnosticRelevance: 'none',
        suggestedIntervention: '',
      },
      {
        id: 'opt-b',
        text: '24',
        isCorrect: false,
        diagnosticStatus: 'diagnostic',
        misconceptionId: 'MATH.ORDER_OF_OPERATIONS.LEFT_TO_RIGHT',
        reasoningPathway:
          'Calculated $(8 + 4) \\times 2 = 12 \\times 2 = 24$, applying operations strictly from left to right.',
        diagnosticRelevance: 'high',
        suggestedIntervention:
          'Highlight multiplication precedence visually using grouping brackets before combining additive terms.',
      },
      {
        id: 'opt-c',
        text: '14',
        isCorrect: false,
        diagnosticStatus: 'diagnostic',
        misconceptionId: 'MATH.ORDER_OF_OPERATIONS.ADD_ALL_OPERANDS',
        reasoningPathway: 'Added all three operands ($8 + 4 + 2 = 14$) instead of multiplying $4 \\times 2$.',
        diagnosticRelevance: 'moderate',
        suggestedIntervention: 'Practice circling operator symbols before executing calculations.',
      },
      {
        id: 'opt-d',
        text: '20',
        isCorrect: false,
        diagnosticStatus: 'non_diagnostic',
        misconceptionId: null,
        reasoningPathway: 'No single unambiguous conceptual rule accounts for 20; treat as non-diagnostic.',
        diagnosticRelevance: 'none',
        suggestedIntervention: '',
      },
    ],
  },
  {
    id: 'q-math-ops-2',
    version: 1,
    ownerId: 'builtin',
    subject: 'Mathematics',
    topic: 'Order of Operations',
    educationalLevel: 'Middle school',
    learningObjective: 'Evaluate arithmetic expressions applying multiplication precedence before addition.',
    text: 'What is the value of $6 + 3 \\times 4$?',
    questionType: 'misconception_focused',
    difficulty: 'introductory',
    correctOptionId: 'opt-b',
    explanation:
      'Multiply $3 \\times 4 = 12$ before adding $6$, giving $6 + 12 = 18$.',
    targetedMisconceptionIds: [
      'MATH.ORDER_OF_OPERATIONS.LEFT_TO_RIGHT',
      'MATH.ORDER_OF_OPERATIONS.ADD_ALL_OPERANDS',
    ],
    approved: true,
    sourceType: 'builtin',
    createdAt: '2026-01-15T09:05:00.000Z',
    updatedAt: '2026-01-15T09:05:00.000Z',
    options: [
      {
        id: 'opt-a',
        text: '36',
        isCorrect: false,
        diagnosticStatus: 'diagnostic',
        misconceptionId: 'MATH.ORDER_OF_OPERATIONS.LEFT_TO_RIGHT',
        reasoningPathway:
          'Computed $(6 + 3) \\times 4 = 9 \\times 4 = 36$, evaluating left to right without multiplication precedence.',
        diagnosticRelevance: 'high',
        suggestedIntervention:
          'Review why multiplication represents repeated groups that must be evaluated prior to adding separate terms.',
      },
      {
        id: 'opt-b',
        text: '18',
        isCorrect: true,
        diagnosticStatus: 'correct',
        misconceptionId: null,
        reasoningPathway: 'Evaluated $3 \\times 4 = 12$ first, then $6 + 12 = 18$.',
        diagnosticRelevance: 'none',
        suggestedIntervention: '',
      },
      {
        id: 'opt-c',
        text: '13',
        isCorrect: false,
        diagnosticStatus: 'diagnostic',
        misconceptionId: 'MATH.ORDER_OF_OPERATIONS.ADD_ALL_OPERANDS',
        reasoningPathway: 'Added $6 + 3 + 4 = 13$ while overlooking multiplication.',
        diagnosticRelevance: 'moderate',
        suggestedIntervention: 'Prompt students to read expressions aloud identifying each operator first.',
      },
      {
        id: 'opt-d',
        text: '21',
        isCorrect: false,
        diagnosticStatus: 'non_diagnostic',
        misconceptionId: null,
        reasoningPathway: 'Unstructured arithmetic slip; non-diagnostic distractor.',
        diagnosticRelevance: 'none',
        suggestedIntervention: '',
      },
    ],
  },
  {
    id: 'q-math-ops-verify',
    version: 1,
    ownerId: 'builtin',
    subject: 'Mathematics',
    topic: 'Order of Operations',
    educationalLevel: 'Middle school',
    learningObjective: 'Evaluate arithmetic expressions applying multiplication precedence before addition.',
    text: 'Verification check: Evaluate $10 + 5 \\times 3$.',
    questionType: 'misconception_focused',
    difficulty: 'introductory',
    correctOptionId: 'opt-c',
    explanation:
      'Multiply $5 \\times 3 = 15$ first, then add $10 + 15 = 25$.',
    targetedMisconceptionIds: [
      'MATH.ORDER_OF_OPERATIONS.LEFT_TO_RIGHT',
      'MATH.ORDER_OF_OPERATIONS.ADD_ALL_OPERANDS',
    ],
    approved: true,
    sourceType: 'builtin',
    isVerification: true,
    interventionId: 'int-demo-ops',
    createdAt: '2026-01-15T09:10:00.000Z',
    updatedAt: '2026-01-15T09:10:00.000Z',
    options: [
      {
        id: 'opt-a',
        text: '45',
        isCorrect: false,
        diagnosticStatus: 'diagnostic',
        misconceptionId: 'MATH.ORDER_OF_OPERATIONS.LEFT_TO_RIGHT',
        reasoningPathway: 'Calculated $(10 + 5) \\times 3 = 45$ strictly from left to right.',
        diagnosticRelevance: 'high',
        suggestedIntervention: 'Re-anchor precedence using concrete grouped quantities.',
      },
      {
        id: 'opt-b',
        text: '18',
        isCorrect: false,
        diagnosticStatus: 'diagnostic',
        misconceptionId: 'MATH.ORDER_OF_OPERATIONS.ADD_ALL_OPERANDS',
        reasoningPathway: 'Added $10 + 5 + 3 = 18$.',
        diagnosticRelevance: 'moderate',
        suggestedIntervention: 'Emphasize distinguishing $\\times$ from $+$ before solving.',
      },
      {
        id: 'opt-c',
        text: '25',
        isCorrect: true,
        diagnosticStatus: 'correct',
        misconceptionId: null,
        reasoningPathway: 'Evaluated $5 \\times 3 = 15$ first, then $10 + 15 = 25$.',
        diagnosticRelevance: 'none',
        suggestedIntervention: '',
      },
      {
        id: 'opt-d',
        text: '35',
        isCorrect: false,
        diagnosticStatus: 'non_diagnostic',
        misconceptionId: null,
        reasoningPathway: 'Non-diagnostic arithmetic distractor.',
        diagnosticRelevance: 'none',
        suggestedIntervention: '',
      },
    ],
  },

  // --- MATHEMATICS: FRACTIONS ---
  {
    id: 'q-math-frac-1',
    version: 1,
    ownerId: 'builtin',
    subject: 'Mathematics',
    topic: 'Fractions',
    educationalLevel: 'Middle school',
    learningObjective: 'Add fractions with unlike denominators using equivalent fractions.',
    text: 'Compute the sum: $\\frac{1}{2} + \\frac{1}{3}$',
    questionType: 'misconception_focused',
    difficulty: 'introductory',
    correctOptionId: 'opt-a',
    explanation:
      'Convert both fractions to the common denominator $6$: $\\frac{3}{6} + \\frac{2}{6} = \\frac{5}{6}$.',
    targetedMisconceptionIds: [
      'MATH.FRACTIONS.ADD_DENOMINATORS',
      'MATH.FRACTIONS.KEEP_LARGER_DENOMINATOR',
    ],
    approved: true,
    sourceType: 'builtin',
    createdAt: '2026-01-15T09:15:00.000Z',
    updatedAt: '2026-01-15T09:15:00.000Z',
    options: [
      {
        id: 'opt-a',
        text: '$\\frac{5}{6}$',
        isCorrect: true,
        diagnosticStatus: 'correct',
        misconceptionId: null,
        reasoningPathway: 'Found common denominator $6$ and summed $\\frac{3}{6} + \\frac{2}{6} = \\frac{5}{6}$.',
        diagnosticRelevance: 'none',
        suggestedIntervention: '',
      },
      {
        id: 'opt-b',
        text: '$\\frac{2}{5}$',
        isCorrect: false,
        diagnosticStatus: 'diagnostic',
        misconceptionId: 'MATH.FRACTIONS.ADD_DENOMINATORS',
        reasoningPathway: 'Added numerators ($1 + 1 = 2$) and denominators ($2 + 3 = 5$) independently.',
        diagnosticRelevance: 'high',
        suggestedIntervention:
          'Show visually that $\\frac{2}{5}$ is smaller than $\\frac{1}{2}$, contradicting the addition of a positive quantity.',
      },
      {
        id: 'opt-c',
        text: '$\\frac{2}{3}$',
        isCorrect: false,
        diagnosticStatus: 'diagnostic',
        misconceptionId: 'MATH.FRACTIONS.KEEP_LARGER_DENOMINATOR',
        reasoningPathway: 'Added numerators ($1 + 1 = 2$) and kept the larger denominator ($3$) without scaling.',
        diagnosticRelevance: 'moderate',
        suggestedIntervention: 'Practice rewriting both fractions as equal-sized partitions before combining.',
      },
      {
        id: 'opt-d',
        text: '$\\frac{1}{6}$',
        isCorrect: false,
        diagnosticStatus: 'non_diagnostic',
        misconceptionId: null,
        reasoningPathway: 'Confused fraction addition with multiplication or subtraction.',
        diagnosticRelevance: 'low',
        suggestedIntervention: '',
      },
    ],
  },

  // --- MATHEMATICS: BASIC ALGEBRA ---
  {
    id: 'q-math-alg-1',
    version: 1,
    ownerId: 'builtin',
    subject: 'Mathematics',
    topic: 'Basic Algebra',
    educationalLevel: 'Secondary school',
    learningObjective: 'Apply the distributive property accurately when solving linear equations.',
    text: 'Solve for $x$: $3(x + 2) = 15$',
    questionType: 'computational',
    difficulty: 'intermediate',
    correctOptionId: 'opt-b',
    explanation:
      'Distribute $3$ across both terms: $3x + 6 = 15 \\implies 3x = 9 \\implies x = 3$.',
    targetedMisconceptionIds: ['MATH.ALGEBRA.DISTRIBUTION_OMISSION'],
    approved: true,
    sourceType: 'builtin',
    createdAt: '2026-01-15T09:20:00.000Z',
    updatedAt: '2026-01-15T09:20:00.000Z',
    options: [
      {
        id: 'opt-a',
        text: '$x = \\frac{13}{3}$',
        isCorrect: false,
        diagnosticStatus: 'diagnostic',
        misconceptionId: 'MATH.ALGEBRA.DISTRIBUTION_OMISSION',
        reasoningPathway: 'Expanded $3(x + 2)$ as $3x + 2 = 15$, yielding $3x = 13$ and $x = \\frac{13}{3}$.',
        diagnosticRelevance: 'high',
        suggestedIntervention: 'Use an area model showing $3$ multiplied by both $x$ and $2$.',
      },
      {
        id: 'opt-b',
        text: '$x = 3$',
        isCorrect: true,
        diagnosticStatus: 'correct',
        misconceptionId: null,
        reasoningPathway: 'Correctly distributed ($3x + 6 = 15$) or divided both sides by $3$ ($x + 2 = 5$).',
        diagnosticRelevance: 'none',
        suggestedIntervention: '',
      },
      {
        id: 'opt-c',
        text: '$x = 7$',
        isCorrect: false,
        diagnosticStatus: 'non_diagnostic',
        misconceptionId: null,
        reasoningPathway: 'Added $2$ instead of subtracting $2$ after dividing by $3$.',
        diagnosticRelevance: 'low',
        suggestedIntervention: '',
      },
      {
        id: 'opt-d',
        text: '$x = 5$',
        isCorrect: false,
        diagnosticStatus: 'non_diagnostic',
        misconceptionId: null,
        reasoningPathway: 'Divided $15$ by $3$ and stopped before subtracting $2$.',
        diagnosticRelevance: 'low',
        suggestedIntervention: '',
      },
    ],
  },

  // --- PHYSICS: NEWTON'S LAWS ---
  {
    id: 'q-phys-newton-1',
    version: 1,
    ownerId: 'builtin',
    subject: 'Physics',
    topic: "Newton's Laws of Motion",
    educationalLevel: 'Secondary school',
    learningObjective: "Apply Newton's first law to distinguish constant velocity from acceleration.",
    text: 'An object moves in a straight line at constant velocity ($v = 4\\text{ m/s}$). What is the net force acting on it?',
    questionType: 'conceptual',
    difficulty: 'intermediate',
    correctOptionId: 'opt-c',
    explanation:
      "By Newton's first law, constant velocity means zero acceleration ($a = 0$), so the net force is $F_{\\text{net}} = ma = 0\\text{ N}$.",
    targetedMisconceptionIds: ['PHYSICS.NEWTONIAN_MECHANICS.MOTION_REQUIRES_NET_FORCE'],
    approved: true,
    sourceType: 'builtin',
    createdAt: '2026-01-15T09:25:00.000Z',
    updatedAt: '2026-01-15T09:25:00.000Z',
    options: [
      {
        id: 'opt-a',
        text: 'A constant net force acting in the direction of motion',
        isCorrect: false,
        diagnosticStatus: 'diagnostic',
        misconceptionId: 'PHYSICS.NEWTONIAN_MECHANICS.MOTION_REQUIRES_NET_FORCE',
        reasoningPathway:
          'Assumes continuous motion requires a continuous unbalanced forward force, conflating velocity with acceleration.',
        diagnosticRelevance: 'high',
        suggestedIntervention:
          "Revisit Newton's first law using low-friction demonstrations and distinguish velocity from acceleration.",
      },
      {
        id: 'opt-b',
        text: 'A net force proportional to its speed',
        isCorrect: false,
        diagnosticStatus: 'diagnostic',
        misconceptionId: 'PHYSICS.NEWTONIAN_MECHANICS.MOTION_REQUIRES_NET_FORCE',
        reasoningPathway: 'Applies an Aristotelian $F \\propto v$ relationship instead of $F_{\\text{net}} = ma$.',
        diagnosticRelevance: 'high',
        suggestedIntervention: 'Contrast force-vs-velocity graphs with force-vs-acceleration graphs.',
      },
      {
        id: 'opt-c',
        text: 'Zero',
        isCorrect: true,
        diagnosticStatus: 'correct',
        misconceptionId: null,
        reasoningPathway: 'Recognizes that constant velocity implies zero acceleration and therefore zero net force.',
        diagnosticRelevance: 'none',
        suggestedIntervention: '',
      },
      {
        id: 'opt-d',
        text: 'A net force acting opposite to the direction of motion',
        isCorrect: false,
        diagnosticStatus: 'non_diagnostic',
        misconceptionId: null,
        reasoningPathway: 'An opposing net force would cause deceleration rather than constant velocity.',
        diagnosticRelevance: 'low',
        suggestedIntervention: '',
      },
    ],
  },
  {
    id: 'q-phys-newton-2',
    version: 1,
    ownerId: 'builtin',
    subject: 'Physics',
    topic: "Newton's Laws of Motion",
    educationalLevel: 'Secondary school',
    learningObjective: "Apply Newton's first law to distinguish constant velocity from acceleration.",
    text: 'A spacecraft coasts through deep space far from any planets with its engines completely shut off. How does its motion behave?',
    questionType: 'conceptual',
    difficulty: 'intermediate',
    correctOptionId: 'opt-a',
    explanation:
      'With zero net external force in deep space, inertia keeps the spacecraft moving in a straight line at constant velocity.',
    targetedMisconceptionIds: ['PHYSICS.NEWTONIAN_MECHANICS.MOTION_REQUIRES_NET_FORCE'],
    approved: true,
    sourceType: 'builtin',
    createdAt: '2026-01-15T09:30:00.000Z',
    updatedAt: '2026-01-15T09:30:00.000Z',
    options: [
      {
        id: 'opt-a',
        text: 'It continues moving at constant velocity in a straight line',
        isCorrect: true,
        diagnosticStatus: 'correct',
        misconceptionId: null,
        reasoningPathway: "Applies Newton's first law accurately in the absence of resistive forces.",
        diagnosticRelevance: 'none',
        suggestedIntervention: '',
      },
      {
        id: 'opt-b',
        text: 'It gradually slows down and stops because no engine force is pushing it',
        isCorrect: false,
        diagnosticStatus: 'diagnostic',
        misconceptionId: 'PHYSICS.NEWTONIAN_MECHANICS.MOTION_REQUIRES_NET_FORCE',
        reasoningPathway:
          'Assumes motion naturally decays without an ongoing propulsive force, transferring everyday friction intuition to space.',
        diagnosticRelevance: 'high',
        suggestedIntervention:
          'Ask what specific object could exert a backward force in empty space to cause deceleration.',
      },
      {
        id: 'opt-c',
        text: 'It stops immediately once the thrusters turn off',
        isCorrect: false,
        diagnosticStatus: 'diagnostic',
        misconceptionId: 'PHYSICS.NEWTONIAN_MECHANICS.MOTION_REQUIRES_NET_FORCE',
        reasoningPathway: 'Treats velocity as strictly tied to instantaneous applied force.',
        diagnosticRelevance: 'high',
        suggestedIntervention: 'Demonstrate momentum and inertia using rolling objects after release.',
      },
      {
        id: 'opt-d',
        text: 'It curves into a circular path automatically',
        isCorrect: false,
        diagnosticStatus: 'non_diagnostic',
        misconceptionId: null,
        reasoningPathway: 'Non-diagnostic distractor unrelated to straight-line inertia.',
        diagnosticRelevance: 'none',
        suggestedIntervention: '',
      },
    ],
  },

  // --- CHEMISTRY: CONSERVATION OF MASS ---
  {
    id: 'q-chem-mass-1',
    version: 1,
    ownerId: 'builtin',
    subject: 'Chemistry',
    topic: 'Conservation of Mass',
    educationalLevel: 'Secondary school',
    learningObjective: 'Explain conservation of total mass in closed chemical systems including gaseous products.',
    text: 'Baking soda and vinegar react inside a tightly sealed rigid flask, producing $\\text{CO}_2$ gas. What happens to the total mass of the flask and its contents?',
    questionType: 'conceptual',
    difficulty: 'intermediate',
    correctOptionId: 'opt-b',
    explanation:
      'Because the container is sealed, no atoms enter or leave. The gaseous $\\text{CO}_2$ has mass equal to the atoms rearranged from the reactants, so total mass remains unchanged.',
    targetedMisconceptionIds: [
      'CHEMISTRY.CONSERVATION_OF_MASS.GAS_HAS_NO_MASS',
      'CHEMISTRY.CONSERVATION_OF_MASS.NEW_SUBSTANCE_ADDS_MASS',
    ],
    approved: true,
    sourceType: 'builtin',
    createdAt: '2026-01-15T09:35:00.000Z',
    updatedAt: '2026-01-15T09:35:00.000Z',
    options: [
      {
        id: 'opt-a',
        text: 'Total mass decreases because solid reactant turns into gas',
        isCorrect: false,
        diagnosticStatus: 'diagnostic',
        misconceptionId: 'CHEMISTRY.CONSERVATION_OF_MASS.GAS_HAS_NO_MASS',
        reasoningPathway:
          'Assumes gaseous products have negligible or zero mass compared to solid/liquid reactants.',
        diagnosticRelevance: 'high',
        suggestedIntervention:
          'Demonstrate weighing an inflated vs deflated pressurized canister or sealed effervescent reaction on a balance.',
      },
      {
        id: 'opt-b',
        text: 'Total mass remains unchanged',
        isCorrect: true,
        diagnosticStatus: 'correct',
        misconceptionId: null,
        reasoningPathway: 'Applies conservation of matter across phase changes within a closed system.',
        diagnosticRelevance: 'none',
        suggestedIntervention: '',
      },
      {
        id: 'opt-c',
        text: 'Total mass increases because gas pressure builds up inside',
        isCorrect: false,
        diagnosticStatus: 'diagnostic',
        misconceptionId: 'CHEMISTRY.CONSERVATION_OF_MASS.NEW_SUBSTANCE_ADDS_MASS',
        reasoningPathway: 'Conflates increased internal gas pressure with creation of additional mass.',
        diagnosticRelevance: 'high',
        suggestedIntervention: 'Distinguish molecular collision pressure from total atom count.',
      },
      {
        id: 'opt-d',
        text: 'Total mass drops to zero once the reaction finishes',
        isCorrect: false,
        diagnosticStatus: 'non_diagnostic',
        misconceptionId: null,
        reasoningPathway: 'Non-diagnostic distractor.',
        diagnosticRelevance: 'none',
        suggestedIntervention: '',
      },
    ],
  },
];

export interface DemoPreset {
  id: string;
  label: string;
  title: string;
  subject: string;
  topic: string;
  educationalLevel: 'Middle school' | 'Secondary school';
  learningObjectives: string[];
  questionIds: string[];
  description: string;
}

export const DEMO_PRESETS: DemoPreset[] = [
  {
    id: 'demo-math-ops',
    label: 'Mathematics · Order of Operations',
    title: 'Order of Operations Diagnostic Lab',
    subject: 'Mathematics',
    topic: 'Order of Operations',
    educationalLevel: 'Middle school',
    learningObjectives: [
      'Evaluate arithmetic expressions applying multiplication precedence before addition.',
    ],
    questionIds: ['q-math-ops-1', 'q-math-ops-2', 'q-math-ops-verify'],
    description:
      'Two diagnostic baseline items plus a closed-loop verification question investigating left-to-right precedence errors.',
  },
  {
    id: 'demo-physics-newton',
    label: "Physics · Newton's First Law",
    title: "Newton's Laws Conceptual Check",
    subject: 'Physics',
    topic: "Newton's Laws of Motion",
    educationalLevel: 'Secondary school',
    learningObjectives: [
      "Apply Newton's first law to distinguish constant velocity from acceleration.",
    ],
    questionIds: ['q-phys-newton-1', 'q-phys-newton-2'],
    description:
      'Investigates the impetus misconception that constant velocity requires a continuous unbalanced force.',
  },
  {
    id: 'demo-chem-mass',
    label: 'Chemistry · Conservation of Mass',
    title: 'Closed-System Mass Conservation',
    subject: 'Chemistry',
    topic: 'Conservation of Mass',
    educationalLevel: 'Secondary school',
    learningObjectives: [
      'Explain conservation of total mass in closed chemical systems including gaseous products.',
    ],
    questionIds: ['q-chem-mass-1'],
    description:
      'Surfaces whether students account for the mass of gaseous products inside a sealed reaction vessel.',
  },
];

/**
 * Clearly labelled Synthetic Demonstration Dataset (never merged silently with live responses).
 * Represents 16 synthetic classroom participants completing Q1, Q2, and post-intervention verification Q3.
 */
export function buildSyntheticDemoDataset(sessionId: string): {
  participants: ClassroomParticipant[];
  responses: StudentResponse[];
  interventions: InterventionRecord[];
} {
  const names = [
    'Lina M.',
    'Karim H.',
    'Nadia S.',
    'Omar T.',
    'Maya R.',
    'Tarek B.',
    'Yasmine K.',
    'Sami D.',
    'Chloe A.',
    'Rami N.',
    'Elena V.',
    'Ziad F.',
    'Hannah P.',
    'Noah C.',
    'Farah J.',
    'Lucas W.',
  ];

  const participants: ClassroomParticipant[] = names.map((displayName, idx) => ({
    id: `syn-stu-${idx + 1}`,
    sessionId,
    displayName,
    joinedAt: new Date(Date.UTC(2026, 10, 28, 9, 10, idx * 8)).toISOString(),
    lastSeenAt: new Date(Date.UTC(2026, 10, 28, 9, 25, idx * 4)).toISOString(),
    isSynthetic: true,
  }));

  // Response patterns:
  // Students 1-6: Repeated left-to-right misconception on Q1 & Q2 (high confidence for 1-4); 5 of 6 improve on Q3!
  // Students 7-8: Mixed evidence (correct on Q1, left-to-right on Q2); both correct on Q3
  // Student 9: Preliminary left-to-right on Q1, answered Q2 correctly, correct on Q3
  // Student 10: Add-all-operands misconception on Q1 & Q2; improved on Q3
  // Students 11-15: Correct across Q1, Q2, Q3
  // Student 16: Participated in Q1 (left-to-right) and Q2 (non-diagnostic), missed Q3 (demonstrates cohort denominator transparency)
  const patterns: Array<{
    q1: [string, 'not_sure' | 'somewhat_sure' | 'very_sure'];
    q2: [string, 'not_sure' | 'somewhat_sure' | 'very_sure'];
    q3: [string, 'not_sure' | 'somewhat_sure' | 'very_sure'] | null;
  }> = [
    { q1: ['opt-b', 'very_sure'], q2: ['opt-a', 'very_sure'], q3: ['opt-c', 'somewhat_sure'] },
    { q1: ['opt-b', 'very_sure'], q2: ['opt-a', 'very_sure'], q3: ['opt-c', 'very_sure'] },
    { q1: ['opt-b', 'very_sure'], q2: ['opt-a', 'somewhat_sure'], q3: ['opt-c', 'somewhat_sure'] },
    { q1: ['opt-b', 'very_sure'], q2: ['opt-a', 'very_sure'], q3: ['opt-a', 'somewhat_sure'] },
    { q1: ['opt-b', 'somewhat_sure'], q2: ['opt-a', 'somewhat_sure'], q3: ['opt-c', 'very_sure'] },
    { q1: ['opt-b', 'not_sure'], q2: ['opt-a', 'somewhat_sure'], q3: ['opt-c', 'somewhat_sure'] },
    { q1: ['opt-a', 'somewhat_sure'], q2: ['opt-a', 'very_sure'], q3: ['opt-c', 'very_sure'] },
    { q1: ['opt-a', 'not_sure'], q2: ['opt-a', 'somewhat_sure'], q3: ['opt-c', 'somewhat_sure'] },
    { q1: ['opt-b', 'not_sure'], q2: ['opt-b', 'somewhat_sure'], q3: ['opt-c', 'very_sure'] },
    { q1: ['opt-c', 'somewhat_sure'], q2: ['opt-c', 'somewhat_sure'], q3: ['opt-c', 'somewhat_sure'] },
    { q1: ['opt-a', 'very_sure'], q2: ['opt-b', 'very_sure'], q3: ['opt-c', 'very_sure'] },
    { q1: ['opt-a', 'very_sure'], q2: ['opt-b', 'very_sure'], q3: ['opt-c', 'very_sure'] },
    { q1: ['opt-a', 'somewhat_sure'], q2: ['opt-b', 'very_sure'], q3: ['opt-c', 'very_sure'] },
    { q1: ['opt-a', 'very_sure'], q2: ['opt-b', 'somewhat_sure'], q3: ['opt-c', 'very_sure'] },
    { q1: ['opt-a', 'not_sure'], q2: ['opt-b', 'somewhat_sure'], q3: ['opt-c', 'very_sure'] },
    { q1: ['opt-b', 'not_sure'], q2: ['opt-d', 'not_sure'], q3: null },
  ];

  const qMap = new Map(BUILTIN_QUESTIONS.map((q) => [q.id, q]));
  const responses: StudentResponse[] = [];

  const pushResp = (
    pIdx: number,
    qId: string,
    selectedOptionId: string,
    confidence: 'not_sure' | 'somewhat_sure' | 'very_sure',
    minuteOffset: number,
    isVerification = false,
    interventionId: string | null = null
  ) => {
    const q = qMap.get(qId)!;
    const opt = q.options.find((o) => o.id === selectedOptionId)!;
    const participantId = participants[pIdx].id;
    responses.push({
      id: `${participantId}_${q.id}_v${q.version}_att1`,
      sessionId,
      participantId,
      questionId: q.id,
      questionVersion: q.version,
      attemptId: 'att1',
      selectedOptionId,
      isCorrect: opt.isCorrect,
      confidence,
      submittedAt: new Date(Date.UTC(2026, 10, 28, 9, minuteOffset, pIdx * 3)).toISOString(),
      durationMs: 7500 + pIdx * 900,
      misconceptionId: opt.misconceptionId,
      diagnosticStatus: opt.diagnosticStatus,
      isVerification,
      interventionId,
    });
  };

  patterns.forEach((pat, idx) => {
    pushResp(idx, 'q-math-ops-1', pat.q1[0], pat.q1[1], 14);
    pushResp(idx, 'q-math-ops-2', pat.q2[0], pat.q2[1], 18);
    if (pat.q3) {
      pushResp(idx, 'q-math-ops-verify', pat.q3[0], pat.q3[1], 24, true, 'int-demo-ops');
    }
  });

  const interventions: InterventionRecord[] = [
    {
      id: 'int-demo-ops',
      sessionId,
      misconceptionId: 'MATH.ORDER_OF_OPERATIONS.LEFT_TO_RIGHT',
      misconceptionTitle: 'Left-to-right evaluation without operator precedence',
      learningObjective: 'Evaluate arithmetic expressions applying multiplication precedence before addition.',
      teachingNote:
        'Modeled grouping multiplication terms visually with parentheses and compared a $10 base fee plus 5 items at $3 each before administering the verification check.',
      baselineQuestionIds: ['q-math-ops-1', 'q-math-ops-2'],
      verificationQuestionId: 'q-math-ops-verify',
      createdAt: '2026-11-28T09:20:00.000Z',
      completedAt: '2026-11-28T09:26:00.000Z',
    },
  ];

  return { participants, responses, interventions };
}
