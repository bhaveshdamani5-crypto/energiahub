import { CONSTANTS } from '../config/constants';

export type GridQuestModule = 'outages' | 'solar' | 'marketplace';

export interface GridQuestStep {
  id: string;
  module: GridQuestModule;
  moduleLabel: string;
  href: string;
  prompt: string;
  options: string[];
  answerIndex: number;
  explanation: string;
  hint: string;
}

export interface GridQuestMission {
  id: string;
  date: string;
  title: string;
  briefing: string;
  steps: GridQuestStep[];
}

const roofCapacity = (roofAreaM2: number) => (
  Math.round(roofAreaM2 * CONSTANTS.USABLE_ROOF_FRACTION / CONSTANTS.AREA_PER_KW_M2 * 10) / 10
);

const missions: Omit<GridQuestMission, 'id' | 'date'>[] = [
  {
    title: 'Monsoon Grid Rescue',
    briefing: 'A storm has interrupted power in one neighbourhood. Help the community respond safely, then plan a clean-energy recovery.',
    steps: [
      {
        id: 'verify-outage',
        module: 'outages',
        moduleLabel: 'Outage Map',
        href: '/outages',
        prompt: 'A forwarded message claims several streets have lost power. What should the community do first?',
        options: ['Check the location and report only what is verified.', 'Treat the forwarded message as a confirmed outage.'],
        answerIndex: 0,
        explanation: 'A specific, verified location helps the community understand the outage without spreading a false report.',
        hint: 'Good reports are useful because they are specific and based on what someone actually observed.',
      },
      {
        id: 'backup-safety',
        module: 'outages',
        moduleLabel: 'Outage Map',
        href: '/outages',
        prompt: 'A household considers using a portable generator during an outage. What should they do?',
        options: ['Follow the manufacturer’s outdoor-use instructions and keep it away from doors and windows.', 'Run it indoors with a window open.'],
        answerIndex: 0,
        explanation: 'Portable generators produce carbon monoxide and must be used outdoors, away from openings, as directed by the manufacturer.',
        hint: 'Generators belong outdoors and away from doors, windows, and vents.',
      },
      {
        id: 'size-solar',
        module: 'solar',
        moduleLabel: 'Solar Calculator',
        href: '/solar',
        prompt: `A sample roof is 100 m². Using the ${Math.round(CONSTANTS.USABLE_ROOF_FRACTION * 100)}% usable-area assumption, about how much solar capacity fits?`,
        options: [`${roofCapacity(100)} kW`, '10 kW'],
        answerIndex: 0,
        explanation: `The estimate uses ${Math.round(CONSTANTS.USABLE_ROOF_FRACTION * 100)} m² of usable space divided by ${CONSTANTS.AREA_PER_KW_M2} m² per kW.`,
        hint: `Apply the usable-roof fraction first, then divide by ${CONSTANTS.AREA_PER_KW_M2} m² per kW.`,
      },
      {
        id: 'choose-marketplace',
        module: 'marketplace',
        moduleLabel: 'Installer Marketplace',
        href: '/marketplace',
        prompt: 'Several neighbours want rooftop solar. What is a smart way to compare options?',
        options: ['Choose the first offer without checking its details.', 'Compare installer details and explore a group-buy option.'],
        answerIndex: 1,
        explanation: 'Comparing offers and verified installer information can help a group make a more informed choice.',
        hint: 'Look for a way to compare providers and coordinate the neighbours’ demand.',
      },
    ],
  },
  {
    title: 'Heatwave at Sunset',
    briefing: 'Evening demand is rising during a heatwave. Make a few informed decisions to help a neighbourhood prepare.',
    steps: [
      {
        id: 'verify-outage',
        module: 'outages',
        moduleLabel: 'Outage Map',
        href: '/outages',
        prompt: 'A resident reports a power cut during peak heat. What makes the report most useful?',
        options: ['A clear location and an observation the resident can confirm.', 'A guess about the cause shared across the whole city.'],
        answerIndex: 0,
        explanation: 'Clear, verified reports help people understand where an outage is happening.',
        hint: 'Separate what the resident observed from what they are guessing.',
      },
      {
        id: 'backup-safety',
        module: 'outages',
        moduleLabel: 'Outage Map',
        href: '/outages',
        prompt: 'A household plans to rely on rooftop solar during a grid outage. What should it verify first?',
        options: ['Whether its system is configured for backup, following installer and equipment guidance.', 'Assume any grid-tied solar system keeps running during a blackout.'],
        answerIndex: 0,
        explanation: 'Many grid-tied systems shut down during an outage unless they are specifically configured for backup.',
        hint: 'Do not assume rooftop solar works during an outage; check the system’s backup setup and guidance.',
      },
      {
        id: 'size-solar',
        module: 'solar',
        moduleLabel: 'Solar Calculator',
        href: '/solar',
        prompt: `A sample roof is 80 m². Using the ${Math.round(CONSTANTS.USABLE_ROOF_FRACTION * 100)}% usable-area assumption, about how much solar capacity fits?`,
        options: ['8 kW', `${roofCapacity(80)} kW`],
        answerIndex: 1,
        explanation: `The estimate uses ${Math.round(80 * CONSTANTS.USABLE_ROOF_FRACTION)} m² of usable space divided by ${CONSTANTS.AREA_PER_KW_M2} m² per kW.`,
        hint: `Use the ${Math.round(CONSTANTS.USABLE_ROOF_FRACTION * 100)}% usable-area assumption before estimating capacity.`,
      },
      {
        id: 'choose-marketplace',
        module: 'marketplace',
        moduleLabel: 'Installer Marketplace',
        href: '/marketplace',
        prompt: 'A housing community is interested in solar. Which action helps residents make a better choice?',
        options: ['Compare installer offers and check the available group-buy details.', 'Select a provider based only on a short advertisement.'],
        answerIndex: 0,
        explanation: 'Comparing offers and reviewing installer information supports a more informed decision.',
        hint: 'Compare more than the headline: review providers and the group-buy details.',
      },
    ],
  },
  {
    title: 'Power Up the Apartment',
    briefing: 'An apartment community wants to reduce its energy costs and prepare for disruptions. Help them choose a practical path.',
    steps: [
      {
        id: 'verify-outage',
        module: 'outages',
        moduleLabel: 'Outage Map',
        href: '/outages',
        prompt: 'During a local interruption, what should a resident add to an outage report?',
        options: ['The location and details they can personally verify.', 'An unconfirmed cause copied from a group chat.'],
        answerIndex: 0,
        explanation: 'Verified details make a report more useful and avoid spreading speculation.',
        hint: 'A helpful report describes what and where, not an unverified explanation.',
      },
      {
        id: 'backup-safety',
        module: 'outages',
        moduleLabel: 'Outage Map',
        href: '/outages',
        prompt: 'During an outage, what is a safe way to prepare to use a home battery?',
        options: ['Check its charge and follow its manufacturer’s operating guidance.', 'Assume it can power every appliance indefinitely.'],
        answerIndex: 0,
        explanation: 'Stored energy is limited; check the battery’s charge and follow the equipment guidance.',
        hint: 'Check the battery’s available charge and limits before relying on it.',
      },
      {
        id: 'size-solar',
        module: 'solar',
        moduleLabel: 'Solar Calculator',
        href: '/solar',
        prompt: `A sample roof is 120 m². Using the ${Math.round(CONSTANTS.USABLE_ROOF_FRACTION * 100)}% usable-area assumption, about how much solar capacity fits?`,
        options: ['12 kW', `${roofCapacity(120)} kW`],
        answerIndex: 1,
        explanation: `The estimate uses ${Math.round(120 * CONSTANTS.USABLE_ROOF_FRACTION)} m² of usable space divided by ${CONSTANTS.AREA_PER_KW_M2} m² per kW.`,
        hint: `First estimate usable area using ${Math.round(CONSTANTS.USABLE_ROOF_FRACTION * 100)}%, then divide by ${CONSTANTS.AREA_PER_KW_M2}.`,
      },
      {
        id: 'choose-marketplace',
        module: 'marketplace',
        moduleLabel: 'Installer Marketplace',
        href: '/marketplace',
        prompt: 'The apartment committee wants residents to explore a shared solar purchase. What should it do?',
        options: ['Review installer information and compare group-buy options.', 'Commit residents before comparing providers or terms.'],
        answerIndex: 0,
        explanation: 'Reviewing provider information and terms helps residents make an informed group decision.',
        hint: 'Review the provider and the terms before asking neighbours to commit.',
      },
    ],
  },
];

export function localDateKey(date: Date): string {
  return new Date(date.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

export function buildGridQuestMission(date = new Date()): GridQuestMission {
  const dateKey = localDateKey(date);
  const [year, month, day] = dateKey.split('-').map(Number);
  const dayNumber = Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
  const mission = missions[((dayNumber % missions.length) + missions.length) % missions.length];
  return { ...mission, id: `gridquest-${dateKey}`, date: dateKey };
}

export function publicGridQuestMission(mission: GridQuestMission) {
  return {
    id: mission.id,
    date: mission.date,
    title: mission.title,
    briefing: mission.briefing,
    steps: mission.steps.map(({ id, module, moduleLabel, href, prompt, options }) => ({
      id,
      module,
      moduleLabel,
      href,
      prompt,
      options,
    })),
  };
}

export function gradeGridQuest(mission: GridQuestMission, choices: number[]) {
  const review = mission.steps.map((step, index) => ({
    id: step.id,
    module: step.module,
    moduleLabel: step.moduleLabel,
    prompt: step.prompt,
    selectedIndex: choices[index],
    correctIndex: step.answerIndex,
    correct: choices[index] === step.answerIndex,
    explanation: step.explanation,
  }));
  const correctCount = review.filter((item) => item.correct).length;
  return {
    correctCount,
    totalCount: mission.steps.length,
    scorePct: Math.round((correctCount / mission.steps.length) * 100),
    points: 10 + correctCount * 5,
    review,
  };
}

export function getGridQuestStreak(dateKeys: string[], today: Date): { current: number; best: number } {
  const dates = new Set(dateKeys);
  const todayKey = localDateKey(today);
  const [year, month, day] = todayKey.split('-').map(Number);
  const todayUtc = Date.UTC(year, month - 1, day);
  const currentStart = dates.has(todayKey) ? 0 : dates.has(localDateKey(new Date(todayUtc - 86_400_000 - 330 * 60_000))) ? 1 : -1;
  let current = 0;
  if (currentStart >= 0) {
    for (let offset = currentStart; ; offset += 1) {
      const key = new Date(todayUtc - offset * 86_400_000).toISOString().slice(0, 10);
      if (!dates.has(key)) break;
      current += 1;
    }
  }

  const sorted = [...dates].sort();
  let best = 0;
  let run = 0;
  let previousDay: number | null = null;
  for (const dateKey of sorted) {
    const [dateYear, dateMonth, dateDay] = dateKey.split('-').map(Number);
    const dayNumber = Math.floor(Date.UTC(dateYear, dateMonth - 1, dateDay) / 86_400_000);
    run = previousDay !== null && dayNumber === previousDay + 1 ? run + 1 : 1;
    best = Math.max(best, run);
    previousDay = dayNumber;
  }
  return { current, best };
}
