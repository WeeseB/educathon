import type { MiniIpItem, RiasecDimension } from '../types/domain';

/**
 * Official O*NET® Mini Interest Profiler (Mini-IP) — 30 Items
 * Source: Rounds, J., Wee, C. J. M., Cao, M., Song, C., & Lewis, P. (2016).
 * Development of an O*NET® Mini Interest Profiler (Mini-IP) for Mobile Devices:
 * Psychometric Characteristics, Appendix A (pp. 18–20).
 * National Center for O*NET Development / U.S. Department of Labor (USDOL/ETA).
 * https://www.onetcenter.org/dl_files/Mini-IP.pdf
 *
 * Verbatim reproduction under Creative Commons Attribution-NoDerivatives 4.0
 * International (CC BY-ND 4.0). Do not modify item wording, order, or RIASEC assignments.
 */

export const ONET_MINI_IP_METADATA = {
  instrumentName: 'O*NET® Mini Interest Profiler (Mini-IP)',
  instrumentVersion: '2016 Official 30-Item Mini-IP (Appendix A, Rounds et al., 2016)',
  developer:
    'University of Illinois at Urbana-Champaign in collaboration with the U.S. Department of Labor, Office of Policy and Research, and the National Center for O*NET Development',
  theoreticalFoundation: "John Holland's RIASEC Vocational Interest Model (Realistic, Investigative, Artistic, Social, Enterprising, Conventional)",
  itemCount: 30,
  itemsPerDimension: 5,
  responseScaleMin: 0,
  responseScaleMax: 4,
  dimensionScoreMin: 0,
  dimensionScoreMax: 20,
  scoringConvention:
    'Deterministic 0–4 response scoring (Strongly Dislike = 0, Dislike = 1, Unsure = 2, Like = 3, Strongly Like = 4). Summing the 5 items per dimension produces a score from 0 to 20.',
  licenseName: 'Creative Commons Attribution-NoDerivatives 4.0 International (CC BY-ND 4.0)',
  licenseUrl: 'https://creativecommons.org/licenses/by-nd/4.0/',
  prescribedAttribution:
    'This page includes information from the O*NET Career Exploration Tools by the U.S. Department of Labor, Employment and Training Administration (USDOL/ETA). Used under the CC BY-ND 4.0 license. O*NET® is a trademark of USDOL/ETA.',
  databaseAttribution:
    'Occupational data is sourced from the O*NET® 31.0 Database by the U.S. Department of Labor, Employment and Training Administration (USDOL/ETA), used under the CC BY 4.0 license. O*NET® is a trademark of USDOL/ETA. ConceptLens is not endorsed by or affiliated with the U.S. Department of Labor.',
  officialLinks: {
    onlineProfiler: 'https://onetinterestprofiler.org/',
    myNextMove: 'https://www.mynextmove.org/explore/ip',
    miniIpReport: 'https://www.onetcenter.org/dl_files/Mini-IP.pdf',
    ipManual: 'https://www.onetcenter.org/reports/IP_Manual.html',
    careerMatchingResearch: 'https://www.onetcenter.org/dl_files/IP_Career_Returns.pdf',
    database: 'https://www.onetcenter.org/database.html',
    toolsLicense: 'https://www.onetcenter.org/license_tools.html',
    databaseLicense: 'https://www.onetcenter.org/license_agreements.html',
    webServices: 'https://services.onetcenter.org/ip',
  },
} as const;

export const OFFICIAL_RESPONSE_ANCHORS = [
  { value: 0, label: 'Strongly Dislike', shortLabel: 'Strongly Dislike' },
  { value: 1, label: 'Dislike', shortLabel: 'Dislike' },
  { value: 2, label: 'Unsure', shortLabel: 'Unsure' },
  { value: 3, label: 'Like', shortLabel: 'Like' },
  { value: 4, label: 'Strongly Like', shortLabel: 'Strongly Like' },
] as const;

export const OFFICIAL_INSTRUCTIONS = [
  'Read each work activity carefully and decide how you would feel about doing that kind of work.',
  'There are no right or wrong answers — this is an exploration of your interests, not a test of knowledge or intelligence.',
  'Try NOT to think about whether you have enough education or training to do the work.',
  'Try NOT to think about how much money you would make doing the work.',
  'Try NOT to base your answers on your current grades or whether you already possess the required skills.',
  'Simply think about whether you would like or dislike doing the activity itself.',
] as const;

export const RIASEC_DIMENSIONS: Record<
  RiasecDimension,
  {
    code: RiasecDimension;
    name: string;
    shortFocus: string;
    description: string;
    exampleActivities: string[];
    accentColor: string;
  }
> = {
  R: {
    code: 'R',
    name: 'Realistic',
    shortFocus: 'Practical, hands-on, mechanical, and physical problem-solving',
    description:
      'People with strong Realistic interests often enjoy practical, hands-on activities involving tools, machines, physical materials, electronics, plants, animals, or working outdoors.',
    exampleActivities: [
      'Building, assembling, or repairing equipment and physical structures',
      'Testing hardware, instruments, or mechanical systems',
      'Working with tangible materials and real-world engineering problems',
    ],
    accentColor: '#0F766E',
  },
  I: {
    code: 'I',
    name: 'Investigative',
    shortFocus: 'Analytical thinking, research, science, and complex inquiry',
    description:
      'People with strong Investigative interests often enjoy exploring ideas, analyzing data, conducting experiments, investigating scientific phenomena, and solving abstract problems.',
    exampleActivities: [
      'Conducting laboratory research or scientific investigations',
      'Analyzing data patterns, models, and mathematical relationships',
      'Diagnosing technical, medical, or environmental questions',
    ],
    accentColor: '#4338CA',
  },
  A: {
    code: 'A',
    name: 'Artistic',
    shortFocus: 'Creative expression, original design, writing, and visual or performing arts',
    description:
      'People with strong Artistic interests often enjoy expressive, unstructured work involving writing, design, visual arts, music, storytelling, media production, or architecture.',
    exampleActivities: [
      'Writing original stories, scripts, or editorial works',
      'Designing visual interfaces, spaces, or graphic systems',
      'Composing music, producing media, or creating artistic works',
    ],
    accentColor: '#7C3AED',
  },
  S: {
    code: 'S',
    name: 'Social',
    shortFocus: 'Teaching, mentoring, healthcare, counseling, and community service',
    description:
      'People with strong Social interests often enjoy collaborating with people, teaching, advising, supporting wellbeing, facilitating learning, and serving communities.',
    exampleActivities: [
      'Teaching, tutoring, or designing educational experiences',
      'Supporting people through counseling, therapy, or healthcare',
      'Organizing community outreach and collaborative programs',
    ],
    accentColor: '#0284C7',
  },
  E: {
    code: 'E',
    name: 'Enterprising',
    shortFocus: 'Leadership, entrepreneurship, strategy, persuasion, and project direction',
    description:
      'People with strong Enterprising interests often enjoy leading teams, launching initiatives, negotiating agreements, making strategic decisions, and advocating for projects or ventures.',
    exampleActivities: [
      'Leading teams, departments, or entrepreneurial ventures',
      'Negotiating agreements and presenting persuasive proposals',
      'Coordinating business strategy, marketing, or operations',
    ],
    accentColor: '#D97706',
  },
  C: {
    code: 'C',
    name: 'Conventional',
    shortFocus: 'Structured systems, data organization, accuracy, and operational reliability',
    description:
      'People with strong Conventional interests often enjoy working with clear procedures, structured information, financial records, databases, scheduling, and systematic quality control.',
    exampleActivities: [
      'Organizing structured data, spreadsheets, or information systems',
      'Auditing accuracy in financial, inventory, or technical records',
      'Managing reliable workflows and administrative operations',
    ],
    accentColor: '#475569',
  },
};

export const RIASEC_ORDER: RiasecDimension[] = ['R', 'I', 'A', 'S', 'E', 'C'];

/**
 * Exact 30 items in official suggested administration order (1..30)
 * from Appendix A of Rounds et al. (2016), Mini-IP.pdf, pp. 19–20.
 */
export const OFFICIAL_MINI_IP_ITEMS: MiniIpItem[] = [
  { index: 1, dimension: 'R', text: 'Build kitchen cabinets' },
  { index: 2, dimension: 'I', text: 'Develop a new medicine' },
  { index: 3, dimension: 'A', text: 'Write books or plays' },
  { index: 4, dimension: 'S', text: 'Help people with personal or emotional problems' },
  { index: 5, dimension: 'E', text: 'Manage a department within a large company' },
  { index: 6, dimension: 'C', text: 'Install software across computers on a large network' },
  { index: 7, dimension: 'R', text: 'Repair household appliances' },
  { index: 8, dimension: 'I', text: 'Study ways to reduce water pollution' },
  { index: 9, dimension: 'A', text: 'Compose or arrange music' },
  { index: 10, dimension: 'S', text: 'Give career guidance to people' },
  { index: 11, dimension: 'E', text: 'Start your own business' },
  { index: 12, dimension: 'C', text: 'Operate a calculator' },
  { index: 13, dimension: 'R', text: 'Assemble electronic parts' },
  { index: 14, dimension: 'I', text: 'Conduct chemical experiments' },
  { index: 15, dimension: 'A', text: 'Create special effects for movies' },
  { index: 16, dimension: 'S', text: 'Perform rehabilitation therapy' },
  { index: 17, dimension: 'E', text: 'Negotiate business contracts' },
  { index: 18, dimension: 'C', text: 'Keep shipping and receiving records' },
  { index: 19, dimension: 'R', text: 'Drive a truck to deliver packages to offices and homes' },
  { index: 20, dimension: 'I', text: 'Examine blood samples using a microscope' },
  { index: 21, dimension: 'A', text: 'Paint sets for plays' },
  { index: 22, dimension: 'S', text: 'Do volunteer work at a non-profit organization' },
  { index: 23, dimension: 'E', text: 'Market a new line of clothing' },
  { index: 24, dimension: 'C', text: 'Inventory supplies using a hand-held computer' },
  { index: 25, dimension: 'R', text: 'Test the quality of parts before shipment' },
  { index: 26, dimension: 'I', text: 'Develop a way to better predict the weather' },
  { index: 27, dimension: 'A', text: 'Write scripts for movies or television shows' },
  { index: 28, dimension: 'S', text: 'Teach a high-school class' },
  { index: 29, dimension: 'E', text: 'Sell merchandise at a department store' },
  { index: 30, dimension: 'C', text: 'Stamp, sort, and distribute mail for an organization' },
];
