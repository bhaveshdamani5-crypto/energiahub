export type WattleLanguage = 'en' | 'hi' | 'kn';

export interface WattleWord {
  word: string;
  href: '/solar' | '/dashboard' | '/learn';
  explanations: Record<WattleLanguage, string>;
  links: Record<WattleLanguage, string>;
}

export const WATTLE_WORDS: WattleWord[] = [
  {
    word: 'SOLAR',
    href: '/solar',
    explanations: {
      en: 'Solar panels turn sunlight into electricity, but shade and time of day affect their output. In Bengaluru, check your roof estimate before choosing a system.',
      hi: 'सौर पैनल सूरज की रोशनी को बिजली में बदलते हैं, लेकिन छाया और दिन का समय उत्पादन को प्रभावित करते हैं। बेंगलुरु में सिस्टम चुनने से पहले अपनी छत का अनुमान देखें।',
      kn: 'ಸೌರ ಫಲಕಗಳು ಸೂರ್ಯನ ಬೆಳಕನ್ನು ವಿದ್ಯುತ್ ಆಗಿ ಪರಿವರ್ತಿಸುತ್ತವೆ; ನೆರಳು ಮತ್ತು ದಿನದ ಸಮಯ ಉತ್ಪಾದನೆಗೆ ಪರಿಣಾಮ ಬೀರುತ್ತವೆ. ಬೆಂಗಳೂರಿನಲ್ಲಿ ವ್ಯವಸ್ಥೆ ಆಯ್ಕೆಮಾಡುವ ಮೊದಲು ನಿಮ್ಮ ಮೇಲ್ಛಾವಣಿಯ ಅಂದಾಜು ನೋಡಿ.',
    },
    links: { en: 'Try the Solar Calculator', hi: 'सोलर कैलकुलेटर देखें', kn: 'ಸೌರ ಕ್ಯಾಲ್ಕುಲೇಟರ್ ನೋಡಿ' },
  },
  {
    word: 'WATTS',
    href: '/dashboard',
    explanations: {
      en: 'Watts describe how quickly an appliance uses energy while it is running; using it for longer uses more electricity. Compare appliance use in your dashboard and switch off what you do not need.',
      hi: 'वाट बताते हैं कि कोई उपकरण चलते समय कितनी तेजी से ऊर्जा लेता है; अधिक देर चलाने पर बिजली की खपत बढ़ती है। डैशबोर्ड में उपयोग देखें और गैरज़रूरी उपकरण बंद करें।',
      kn: 'ವ್ಯಾಟ್‌ಗಳು ಸಾಧನ ಚಾಲನೆಯಲ್ಲಿರುವಾಗ ಅದು ಎಷ್ಟು ವೇಗವಾಗಿ ವಿದ್ಯುತ್ ಬಳಸುತ್ತದೆ ಎಂಬುದನ್ನು ಸೂಚಿಸುತ್ತವೆ; ಹೆಚ್ಚು ಸಮಯ ಬಳಸಿದರೆ ಬಳಕೆ ಹೆಚ್ಚುತ್ತದೆ. ಡ್ಯಾಶ್‌ಬೋರ್ಡ್‌ನಲ್ಲಿ ಬಳಕೆಯನ್ನು ನೋಡಿ, ಅಗತ್ಯವಿಲ್ಲದ ಸಾಧನಗಳನ್ನು ಆಫ್ ಮಾಡಿ.',
    },
    links: { en: 'Review your energy use', hi: 'अपनी ऊर्जा खपत देखें', kn: 'ನಿಮ್ಮ ವಿದ್ಯುತ್ ಬಳಕೆ ನೋಡಿ' },
  },
  {
    word: 'PANEL',
    href: '/solar',
    explanations: {
      en: 'A solar panel contains cells that make electricity from sunlight. Keep the system clear of avoidable shade and use the roof calculator to plan its size.',
      hi: 'सौर पैनल में ऐसी कोशिकाएँ होती हैं जो धूप से बिजली बनाती हैं। अनावश्यक छाया से बचाएँ और आकार की योजना के लिए रूफ कैलकुलेटर देखें।',
      kn: 'ಸೌರ ಫಲಕದಲ್ಲಿರುವ ಕೋಶಗಳು ಸೂರ್ಯನ ಬೆಳಕಿನಿಂದ ವಿದ್ಯುತ್ ಉತ್ಪಾದಿಸುತ್ತವೆ. ತಪ್ಪಿಸಬಹುದಾದ ನೆರಳನ್ನು ಕಡಿಮೆ ಮಾಡಿ ಮತ್ತು ಗಾತ್ರ ಯೋಜಿಸಲು ರೂಫ್ ಕ್ಯಾಲ್ಕುಲೇಟರ್ ಬಳಸಿ.',
    },
    links: { en: 'Plan a rooftop system', hi: 'छत के सोलर की योजना बनाएँ', kn: 'ಮೇಲ್ಛಾವಣಿ ಸೌರ ವ್ಯವಸ್ಥೆ ಯೋಜಿಸಿ' },
  },
  {
    word: 'VOLTS',
    href: '/learn',
    explanations: {
      en: 'Volts measure electrical potential, while watts describe power use. Leave electrical checks to a qualified person and save energy by choosing efficient appliances.',
      hi: 'वोल्ट विद्युत विभव मापते हैं, जबकि वाट बिजली की शक्ति बताते हैं। बिजली की जाँच योग्य व्यक्ति से करवाएँ और कुशल उपकरण चुनकर ऊर्जा बचाएँ।',
      kn: 'ವೋಲ್ಟ್‌ಗಳು ವಿದ್ಯುತ್ ವಿಭವವನ್ನು ಅಳೆಯುತ್ತವೆ; ವ್ಯಾಟ್‌ಗಳು ವಿದ್ಯುತ್ ಶಕ್ತಿಯ ಬಳಕೆಯನ್ನು ಸೂಚಿಸುತ್ತವೆ. ವಿದ್ಯುತ್ ಪರಿಶೀಲನೆಯನ್ನು ಅರ್ಹ ವ್ಯಕ್ತಿಗೆ ಬಿಡಿ ಮತ್ತು ದಕ್ಷ ಸಾಧನಗಳನ್ನು ಆಯ್ಕೆಮಾಡಿ.',
    },
    links: { en: 'Explore energy lessons', hi: 'ऊर्जा के पाठ देखें', kn: 'ಇಂಧನ ಪಾಠಗಳನ್ನು ನೋಡಿ' },
  },
  {
    word: 'METER',
    href: '/dashboard',
    explanations: {
      en: 'An electricity meter records the energy your home uses. Compare readings over similar time periods to notice changes and investigate unusually high use.',
      hi: 'बिजली मीटर आपके घर की ऊर्जा खपत दर्ज करता है। समान अवधि की रीडिंग की तुलना करें और असामान्य रूप से अधिक खपत की जाँच करें।',
      kn: 'ವಿದ್ಯುತ್ ಮೀಟರ್ ನಿಮ್ಮ ಮನೆಯ ಬಳಕೆಯನ್ನು ದಾಖಲಿಸುತ್ತದೆ. ಸಮಾನ ಅವಧಿಗಳ ಓದುಗಳನ್ನು ಹೋಲಿಸಿ, ಅಸಾಮಾನ್ಯವಾಗಿ ಹೆಚ್ಚಿದ ಬಳಕೆಯನ್ನು ಪರಿಶೀಲಿಸಿ.',
    },
    links: { en: 'Open your Dashboard', hi: 'डैशबोर्ड खोलें', kn: 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ತೆರೆಯಿರಿ' },
  },
  {
    word: 'UNITS',
    href: '/dashboard',
    explanations: {
      en: 'One electricity “unit” is one kilowatt-hour (kWh), the energy used by a 1,000-watt appliance running for one hour. Check your bill units each month and look for avoidable use.',
      hi: 'बिजली की एक “यूनिट” एक किलोवाट-घंटा (kWh) होती है; 1,000-वाट उपकरण को एक घंटे चलाने से इतनी ऊर्जा लगती है। हर महीने बिल की यूनिट देखें और अनावश्यक खपत घटाएँ।',
      kn: 'ವಿದ್ಯುತ್‌ನ ಒಂದು “ಯುನಿಟ್” ಒಂದು ಕಿಲೋವಾಟ್-ಗಂಟೆ (kWh); 1,000-ವ್ಯಾಟ್ ಸಾಧನವನ್ನು ಒಂದು ಗಂಟೆ ಬಳಸಿದರೆ ಅಷ್ಟೇ ಶಕ್ತಿ ಬಳಕೆಯಾಗುತ್ತದೆ. ಪ್ರತಿ ತಿಂಗಳು ಬಿಲ್‌ನ ಯುನಿಟ್‌ಗಳನ್ನು ನೋಡಿ ಅನಗತ್ಯ ಬಳಕೆಯನ್ನು ಕಡಿಮೆ ಮಾಡಿ.',
    },
    links: { en: 'Track your household use', hi: 'घर की खपत ट्रैक करें', kn: 'ಮನೆಯ ಬಳಕೆಯನ್ನು ಗಮನಿಸಿ' },
  },
  {
    word: 'POWER',
    href: '/dashboard',
    explanations: {
      en: 'Power is the rate at which electricity is being used; energy is the total used over time. Shorter use of high-power appliances such as heaters can reduce your monthly units.',
      hi: 'पावर बताती है कि बिजली कितनी तेजी से उपयोग हो रही है; ऊर्जा समय के साथ कुल खपत है। हीटर जैसे अधिक पावर वाले उपकरण कम देर चलाने से मासिक यूनिट घट सकती हैं।',
      kn: 'ವಿದ್ಯುತ್ ಎಷ್ಟು ವೇಗವಾಗಿ ಬಳಕೆಯಾಗುತ್ತಿದೆ ಎಂಬುದನ್ನು ಪವರ್ ಸೂಚಿಸುತ್ತದೆ; ಕಾಲಾವಧಿಯ ಒಟ್ಟು ಬಳಕೆ ಶಕ್ತಿಯಾಗಿದೆ. ಹೀಟರ್‌ನಂತಹ ಹೆಚ್ಚು ಪವರ್ ಸಾಧನಗಳನ್ನು ಕಡಿಮೆ ಸಮಯ ಬಳಸಿದರೆ ಮಾಸಿಕ ಯುನಿಟ್ ಕಡಿಮೆಯಾಗಬಹುದು.',
    },
    links: { en: 'Review your energy use', hi: 'अपनी ऊर्जा खपत देखें', kn: 'ನಿಮ್ಮ ವಿದ್ಯುತ್ ಬಳಕೆ ನೋಡಿ' },
  },
  {
    word: 'WASTE',
    href: '/dashboard',
    explanations: {
      en: 'Energy is wasted when devices run without a useful purpose, including lights left on in empty rooms. Turn off what is not needed and check standby devices.',
      hi: 'खाली कमरे में जलती लाइट जैसे बिना ज़रूरत चलने वाले उपकरण ऊर्जा बर्बाद करते हैं। गैरज़रूरी चीज़ें बंद करें और स्टैंडबाय उपकरणों पर ध्यान दें।',
      kn: 'ಖಾಲಿ ಕೊಠಡಿಯಲ್ಲಿ ದೀಪ ಉರಿಯುವುದೂ ಸೇರಿದಂತೆ, ಅಗತ್ಯವಿಲ್ಲದೆ ಸಾಧನಗಳು ಓಡಿದರೆ ವಿದ್ಯುತ್ ವ್ಯರ್ಥವಾಗುತ್ತದೆ. ಅಗತ್ಯವಿಲ್ಲದವುಗಳನ್ನು ಆಫ್ ಮಾಡಿ ಮತ್ತು ಸ್ಟ್ಯಾಂಡ್‌ಬೈ ಸಾಧನಗಳನ್ನು ಗಮನಿಸಿ.',
    },
    links: { en: 'Find energy-saving ideas', hi: 'ऊर्जा बचत के उपाय देखें', kn: 'ವಿದ್ಯುತ್ ಉಳಿಸುವ ಸಲಹೆಗಳನ್ನು ನೋಡಿ' },
  },
  {
    word: 'USAGE',
    href: '/dashboard',
    explanations: {
      en: 'Usage is the electricity consumed over time, commonly shown as kWh on a bill. Record readings regularly so you can spot a change and adjust habits.',
      hi: 'समय के साथ उपयोग की गई बिजली को खपत कहते हैं; बिल में यह आमतौर पर kWh में दिखती है। रीडिंग नियमित दर्ज करें ताकि बदलाव पहचानकर आदतें सुधार सकें।',
      kn: 'ಕಾಲಾವಧಿಯಲ್ಲಿ ಬಳಸಿದ ವಿದ್ಯುತ್ ಬಳಕೆಯಾಗಿದೆ; ಬಿಲ್‌ನಲ್ಲಿ ಇದನ್ನು ಸಾಮಾನ್ಯವಾಗಿ kWh ಎಂದು ತೋರಿಸಲಾಗುತ್ತದೆ. ಬದಲಾವಣೆಗಳನ್ನು ಗುರುತಿಸಲು ಓದುಗಳನ್ನು ನಿಯಮಿತವಾಗಿ ದಾಖಲಿಸಿ.',
    },
    links: { en: 'Open your Dashboard', hi: 'डैशबोर्ड खोलें', kn: 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ತೆರೆಯಿರಿ' },
  },
  {
    word: 'SHADE',
    href: '/solar',
    explanations: {
      en: 'Shade on solar panels can lower their electricity output. Check shadows at different times and plan around them rather than removing healthy trees.',
      hi: 'सौर पैनलों पर छाया से बिजली उत्पादन घट सकता है। अलग-अलग समय की छाया देखें और स्वस्थ पेड़ों को हटाने के बजाय उसी के अनुसार योजना बनाएँ।',
      kn: 'ಸೌರ ಫಲಕಗಳ ಮೇಲಿನ ನೆರಳು ವಿದ್ಯುತ್ ಉತ್ಪಾದನೆಯನ್ನು ಕಡಿಮೆ ಮಾಡಬಹುದು. ಬೇರೆ ಸಮಯಗಳಲ್ಲಿ ನೆರಳನ್ನು ಪರಿಶೀಲಿಸಿ; ಆರೋಗ್ಯಕರ ಮರಗಳನ್ನು ಕಡಿಯುವ ಬದಲು ಅದಕ್ಕೆ ತಕ್ಕಂತೆ ಯೋಜಿಸಿ.',
    },
    links: { en: 'Check your roof estimate', hi: 'छत का अनुमान देखें', kn: 'ಮೇಲ್ಛಾವಣಿಯ ಅಂದಾಜು ನೋಡಿ' },
  },
  {
    word: 'GREEN',
    href: '/solar',
    explanations: {
      en: 'Green electricity comes from sources with lower emissions, such as sunlight and wind. When rooftop solar is available, running flexible tasks in daylight can make better use of it.',
      hi: 'हरित बिजली सूरज और हवा जैसे कम उत्सर्जन वाले स्रोतों से आती है। छत का सोलर उपलब्ध हो तो लचीले काम दिन में करके उसका बेहतर उपयोग करें।',
      kn: 'ಸೂರ್ಯ ಮತ್ತು ಗಾಳಿಯಂತಹ ಕಡಿಮೆ ಹೊರಸೂಸುವ ಮೂಲಗಳಿಂದ ಹಸಿರು ವಿದ್ಯುತ್ ದೊರೆಯುತ್ತದೆ. ಮೇಲ್ಛಾವಣಿ ಸೌರಶಕ್ತಿ ಲಭ್ಯವಿದ್ದರೆ, ಸಾಧ್ಯವಾದ ಕೆಲಸಗಳನ್ನು ಹಗಲಿನಲ್ಲಿ ಮಾಡಿ ಅದನ್ನು ಉತ್ತಮವಾಗಿ ಬಳಸಿ.',
    },
    links: { en: 'Explore rooftop solar', hi: 'रूफटॉप सोलर देखें', kn: 'ಮೇಲ್ಛಾವಣಿ ಸೌರಶಕ್ತಿ ನೋಡಿ' },
  },
  {
    word: 'STORE',
    href: '/learn',
    explanations: {
      en: 'A battery stores electricity for later, but it has limited capacity and is not a source of endless energy. Use storage according to its instructions and keep reducing avoidable demand.',
      hi: 'बैटरी बिजली को बाद में उपयोग के लिए जमा करती है, लेकिन उसकी क्षमता सीमित होती है। निर्देशों के अनुसार उपयोग करें और अनावश्यक खपत घटाते रहें।',
      kn: 'ಬ್ಯಾಟರಿ ವಿದ್ಯುತ್ ಅನ್ನು ನಂತರದ ಬಳಕೆಗಾಗಿ ಸಂಗ್ರಹಿಸುತ್ತದೆ, ಆದರೆ ಅದರ ಸಾಮರ್ಥ್ಯ ಸೀಮಿತ. ಸೂಚನೆಗಳಂತೆ ಬಳಸಿ ಮತ್ತು ಅನಗತ್ಯ ಬಳಕೆಯನ್ನು ಕಡಿಮೆ ಮಾಡಿ.',
    },
    links: { en: 'Explore energy lessons', hi: 'ऊर्जा के पाठ देखें', kn: 'ಇಂಧನ ಪಾಠಗಳನ್ನು ನೋಡಿ' },
  },
];

export const WATTLE_ALLOWED_GUESSES = new Set([
  ...WATTLE_WORDS.map(({ word }) => word),
  'ABOUT', 'ABOVE', 'ADIEU', 'AUDIO', 'AWARE', 'BILLS', 'BRAIN', 'BRING', 'BUILD', 'CHAIR',
  'CLEAN', 'CLEAR', 'CLOUD', 'CRANE', 'DAILY', 'EARTH', 'EARLY', 'FLAME', 'FLOWS', 'FOCUS',
  'FRESH', 'GAMES', 'HABIT', 'HELLO', 'HOUSE', 'LATER', 'LEARN', 'LEVEL',
  'LIGHT', 'LOCAL', 'LOWER', 'MONEY', 'MONTH', 'NIGHT', 'OCEAN', 'OFFER', 'PLANT', 'PLUGS',
  'PRICE', 'RAISE', 'REACT', 'RENEW', 'RIGHT', 'ROOFS', 'SCORE', 'SHARE', 'SLATE', 'SMART',
  'SOLVE', 'SOUND', 'SPEND', 'STARE', 'STARS', 'STORE', 'STOVE', 'STUDY', 'SUNNY', 'SWEAT',
  'TIMER', 'TRACE', 'TREES', 'VALUE', 'WASTE', 'WATER', 'WATTS', 'WIRES', 'WORLD',
]);

export function getWattleWord(dayNumber: number): WattleWord {
  return WATTLE_WORDS[((dayNumber % WATTLE_WORDS.length) + WATTLE_WORDS.length) % WATTLE_WORDS.length];
}

export function scoreWattleGuess(answer: string, guess: string): Array<'correct' | 'present' | 'absent'> {
  const result: Array<'correct' | 'present' | 'absent'> = Array(guess.length).fill('absent');
  const remaining = new Map<string, number>();

  for (let index = 0; index < answer.length; index += 1) {
    if (guess[index] === answer[index]) {
      result[index] = 'correct';
    } else {
      remaining.set(answer[index], (remaining.get(answer[index]) ?? 0) + 1);
    }
  }

  for (let index = 0; index < guess.length; index += 1) {
    if (result[index] === 'correct') continue;
    const count = remaining.get(guess[index]) ?? 0;
    if (count > 0) {
      result[index] = 'present';
      remaining.set(guess[index], count - 1);
    }
  }

  return result;
}

export function wattleDayNumber(dateKey: string): number {
  const [year, month, day] = dateKey.split('-').map(Number);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}
