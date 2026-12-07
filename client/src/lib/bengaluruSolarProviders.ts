export type BengaluruSolarProvider = {
  id: string;
  name: string;
  address: string;
  phone: string;
  website: string;
  photoLink: string;
  photoLinkLabel: string;
  description: string;
  priceReference: string;
  priceSource?: { label: string; url: string };
};

export const BENGALURU_SOLAR_PROVIDERS: BengaluruSolarProvider[] = [
  {
    id: 'ecosoch',
    name: 'EcoSoch Solar',
    address: '#940, Sha Arcade, 2nd Phase, NTI Layout, Rajiv Gandhinagar, Kodigehalli, Bengaluru 560097',
    phone: '+91 81234 10101',
    website: 'https://ecosoch.com/',
    photoLink: 'https://ecosoch.com/work',
    photoLinkLabel: 'See projects on official site',
    description: 'Rooftop solar for homes, apartments, and businesses.',
    priceReference: '3 kW: ₹2,61,000 gross; about ₹1,83,000 after the listed ₹78,000 subsidy. October 2026 list, Essential package, standard roof.',
    priceSource: { label: 'Official price list', url: 'https://ecosoch.com/residential#prices' },
  },
  {
    id: 'eltron-energy',
    name: 'Eltron Energy',
    address: '1st Floor, 228, 100 Feet Road, HRBR Layout 1st Block, Kalyan Nagar, Bengaluru 560043',
    phone: '+91 79750 09078',
    website: 'https://eltronenergy.com/',
    photoLink: 'https://eltronenergy.com/',
    photoLinkLabel: 'See installations on official site',
    description: 'Residential, commercial, and industrial rooftop solar; free site survey.',
    priceReference: '3 kW: about ₹2,28,000 before subsidy and ₹1,50,000 after the listed ₹78,000 subsidy. Indicative guide price; final quote follows a site survey.',
    priceSource: { label: 'Official Bengaluru cost guide', url: 'https://eltronenergy.com/rooftop-solar-cost-bangalore/' },
  },
  {
    id: 'lightleader',
    name: 'LightLeader',
    address: '#22, 2nd Floor, 100 Feet Road, 6th Block, 3rd Phase, BSK 3rd Stage, Bengaluru 560085',
    phone: '+91 93809 38706',
    website: 'https://lightleader.in/',
    photoLink: 'https://lightleader.in/',
    photoLinkLabel: 'See images on official site',
    description: 'Rooftop solar installation, system design, supply, and maintenance.',
    priceReference: 'No fixed installation price is published. Its calculator is indicative; request a site-specific quote.',
    priceSource: { label: 'Official solar calculator', url: 'https://lightleader.in/solar-calculator/' },
  },
  {
    id: 'moleyar-renewables',
    name: 'Moleyar Renewables',
    address: '392, 2nd Floor, VBH Complex, BEML 5th Stage, Rajarajeshwari Nagar, Bengaluru 560098',
    phone: '+91 80959 71801',
    website: 'https://moleyarrenewables.in/',
    photoLink: 'https://moleyarrenewables.in/',
    photoLinkLabel: 'See installations on official site',
    description: 'On-grid, off-grid, and hybrid rooftop solar across Bengaluru.',
    priceReference: 'No fixed residential installation price is published; request a site-specific quote.',
  },
  {
    id: 'hyde-source',
    name: 'Hyde Source',
    address: '45, 5th Main Road, Raghavendra Nagar, Kalkere, Bengaluru 560016',
    phone: '+91 93807 81216',
    website: 'https://www.hydesource.com/',
    photoLink: 'https://www.hydesource.com/',
    photoLinkLabel: 'See installations on official site',
    description: 'Rooftop solar for residences, apartments, commercial spaces, and industries.',
    priceReference: 'No fixed installation price is published; request an itemized quote for your roof.',
  },
  {
    id: 'orb-energy',
    name: 'Orb Energy',
    address: '95, Digital Park Road, 2nd Stage, Yeshwanthpur, Bengaluru 560022',
    phone: '1800 121 2282',
    website: 'https://www.orbenergy.com/',
    photoLink: 'https://www.orbenergy.com/residential-rooftop-solar/',
    photoLinkLabel: 'See solar system photos on official site',
    description: 'Residential rooftop solar systems, including grid-connected and hybrid options.',
    priceReference: 'No fixed residential installation price is published; contact Orb for a site visit and quote.',
  },
];
