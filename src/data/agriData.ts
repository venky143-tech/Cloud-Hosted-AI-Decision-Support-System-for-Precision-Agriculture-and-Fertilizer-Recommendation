export type AppModule =
  | 'monitoring'
  | 'iot'
  | 'predictions'
  | 'irrigation'
  | 'advisory'
  | 'fertilizer'
  | 'twin3d'
  | 'ailab';

export interface UserProfile {
  uid?: string;
  name: string;
  email: string;
  farmName: string;
  role: string;
  avatarUrl: string;
  authMode?: 'firebase' | 'local';
  defaultLatitude?: number;
  defaultLongitude?: number;
  defaultLocationLabel?: string;
}

export interface ActivityEvent {
  id: string;
  fieldId?: string;
  time: string;
  message: string;
  category: 'pump' | 'sensor' | 'alert';
}

export interface FieldProfile {
  id: string;
  name: string;
  crop: string;
  acres: number;
  soilType: string;
  latitude: number;
  longitude: number;
  locationLabel: string;
  soilTemp: number;
  soilMoisture: number;
  phLevel: number;
  microbialActivity: number;
  humidity: number;
  batteryLevel: number;
  signalStrength: number;
  soilHealthScore: number;
  pumpOn: boolean;
  autoIrrigation: boolean;
  moistureThreshold: number;
  npk: { n: number; p: number; k: number };
  deltas: {
    moisture: string;
    moistureUp: boolean;
    ph: string;
    phUp: boolean;
    microbial: string;
    microbialUp: boolean;
    humidity: string;
    humidityUp: boolean;
  };
  iotSeries: {
    '24h': { labels: string[]; moisture: number[]; ph: number[]; microbial: number[]; humidity: number[] };
    '7d': { labels: string[]; moisture: number[]; ph: number[]; microbial: number[]; humidity: number[] };
    '30d': { labels: string[]; moisture: number[]; ph: number[]; microbial: number[]; humidity: number[] };
  };
  monitoringTrends: {
    '1d': { labels: string[]; moisture: number[]; ph: number[]; temp: number[] };
    '1w': { labels: string[]; moisture: number[]; ph: number[]; temp: number[] };
    '1m': { labels: string[]; moisture: number[]; ph: number[]; temp: number[] };
  };
}

export const FARM_LOCATION_PRESETS = [
  { label: 'Ludhiana, Punjab (IN)', lat: 30.901, lon: 75.8573 },
  { label: 'Nashik, Maharashtra (IN)', lat: 19.9975, lon: 73.7898 },
  { label: 'Des Moines, Iowa (US)', lat: 41.5868, lon: -93.625 },
  { label: 'Fresno, California (US)', lat: 36.7378, lon: -119.7871 },
  { label: 'New Delhi, NCR (IN)', lat: 28.6139, lon: 77.209 },
] as const;

export const ASSETS = {
  loginBackdrop: '/src/assets/images/login_aerial_fields_1796900277066.jpg',
  cornfieldStrip: '/src/assets/images/crop_cornfield_strip_1796900278079.jpg',
  farmBanner: '/src/assets/images/farm_horizon_banner_1796900278224.jpg',
  sproutSoil: '/src/assets/images/sprout_soil_closeup_1796900278995.jpg',
  fieldAerialMap: '/src/assets/images/field_aerial_map_1796900278711.jpg',
  farmerAvatar: '/src/assets/images/farmer_profile_avatar_1796900278509.jpg',
} as const;

export const DEFAULT_USER: UserProfile = {
  name: 'Rajesh Kumar',
  email: 'rajesh.kumar@smartkisan.in',
  farmName: 'Green Valley Farms',
  role: 'Lead Agronomist',
  avatarUrl: ASSETS.farmerAvatar,
  authMode: 'local',
  defaultLatitude: 30.901,
  defaultLongitude: 75.8573,
  defaultLocationLabel: 'Ludhiana, Punjab (IN)',
};

export const INITIAL_FIELDS: FieldProfile[] = [
  {
    id: 'north-field',
    name: 'North Field',
    crop: 'Wheat',
    acres: 25,
    soilType: 'Loamy',
    latitude: 30.901,
    longitude: 75.8573,
    locationLabel: 'Ludhiana, Punjab (IN)',
    soilTemp: 27.0,
    soilMoisture: 51.3,
    phLevel: 6.7,
    microbialActivity: 43.1,
    humidity: 65.3,
    batteryLevel: 85.0,
    signalStrength: 72.0,
    soilHealthScore: 92,
    pumpOn: true,
    autoIrrigation: true,
    moistureThreshold: 38,
    npk: { n: 123, p: 50, k: 102 },
    deltas: {
      moisture: '11.3%',
      moistureUp: true,
      ph: '2.1%',
      phUp: false,
      microbial: '108.7%',
      microbialUp: true,
      humidity: '4.0%',
      humidityUp: false,
    },
    iotSeries: {
      '24h': {
        labels: ['14:01', '13:01', '12:01', '11:01', '10:01', '08:46', '07:31', '06:16', '05:01', '03:46', '02:16'],
        moisture: [51, 46, 52, 62, 54, 45, 55, 61, 56, 51, 49, 58, 67, 58, 49, 48, 66, 55, 45, 55, 68, 66, 54, 51, 45, 69, 58, 53, 55, 51, 57, 45, 71, 67, 49, 63, 58, 68, 58, 52, 63, 69, 54, 62, 52, 47, 58, 56],
        ph: [6.8, 7.0, 7.1, 7.0, 7.2, 6.4, 7.0, 6.5, 7.2, 6.7, 6.7, 7.5, 7.1, 6.7, 6.7, 7.6, 7.5, 6.8, 7.1, 6.4, 6.7, 6.6, 7.5, 7.2, 6.5, 6.9, 7.0, 7.1, 6.9, 6.4, 6.6, 7.1, 7.4, 6.4, 6.3, 6.6, 6.3, 6.3, 7.5, 6.3, 6.8, 7.4, 7.0, 7.4, 7.3, 7.2, 7.2, 6.4],
        microbial: [28, 31, 30, 35, 34, 33, 38, 36, 39, 41, 40, 42, 43, 41, 44, 42, 45, 43, 40, 42, 44, 43, 41, 43],
        humidity: [68, 66, 67, 64, 63, 65, 62, 61, 64, 66, 67, 65, 63, 64, 66, 68, 67, 65, 64, 63, 66, 65, 64, 65],
      },
      '7d': {
        labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
        moisture: [44, 47, 52, 49, 55, 53, 51.3],
        ph: [6.5, 6.6, 6.8, 6.7, 6.6, 6.7, 6.7],
        microbial: [24.2, 27.8, 31.4, 34.0, 38.5, 41.2, 43.1],
        humidity: [69, 68, 64, 63, 66, 67, 65.3],
      },
      '30d': {
        labels: ['Wk 1', 'Wk 2', 'Wk 3', 'Wk 4'],
        moisture: [42.5, 46.8, 49.4, 51.3],
        ph: [6.4, 6.5, 6.6, 6.7],
        microbial: [20.5, 28.4, 36.2, 43.1],
        humidity: [70.2, 67.8, 66.1, 65.3],
      },
    },
    monitoringTrends: {
      '1d': {
        labels: ['12AM', '2AM', '4AM', '6AM', '8AM', '10AM', '12PM', '2PM', '4PM', '6PM', '8PM'],
        moisture: [56, 67, 78, 67, 55, 52, 57, 70, 80, 72, 60],
        ph: [41, 44, 48, 47, 38, 36, 41, 48, 46, 43, 45],
        temp: [22, 24, 29, 41, 59, 74, 71, 49, 34, 31, 27],
      },
      '1w': {
        labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
        moisture: [48, 54, 62, 58, 66, 61, 51],
        ph: [42, 44, 46, 45, 44, 45, 46],
        temp: [25, 26, 28, 29, 27, 26, 27],
      },
      '1m': {
        labels: ['May 1', 'May 7', 'May 14', 'May 21', 'May 28', 'Jun 4'],
        moisture: [44, 51, 59, 53, 62, 51],
        ph: [40, 42, 43, 44, 45, 46],
        temp: [24, 25, 27, 28, 29, 27],
      },
    },
  },
  {
    id: 'south-block',
    name: 'South Block',
    crop: 'Corn & Soybeans',
    acres: 42,
    soilType: 'Black',
    latitude: 41.5868,
    longitude: -93.625,
    locationLabel: 'Des Moines, Iowa (US)',
    soilTemp: 28.4,
    soilMoisture: 46.0,
    phLevel: 6.6,
    microbialActivity: 39.4,
    humidity: 61.8,
    batteryLevel: 91.0,
    signalStrength: 84.0,
    soilHealthScore: 89,
    pumpOn: false,
    autoIrrigation: true,
    moistureThreshold: 36,
    npk: { n: 112, p: 54, k: 98 },
    deltas: {
      moisture: '6.4%',
      moistureUp: true,
      ph: '0.8%',
      phUp: true,
      microbial: '44.2%',
      microbialUp: true,
      humidity: '2.5%',
      humidityUp: false,
    },
    iotSeries: {
      '24h': {
        labels: ['14:01', '13:01', '12:01', '11:01', '10:01', '08:46', '07:31', '06:16', '05:01', '03:46', '02:16'],
        moisture: [44, 43, 47, 50, 48, 45, 49, 52, 48, 45, 46, 51, 54, 49, 44, 45, 53, 49, 43, 47, 55, 53, 47, 46],
        ph: [6.5, 6.6, 6.7, 6.6, 6.8, 6.4, 6.7, 6.5, 6.8, 6.6, 6.6, 6.9, 6.7, 6.5, 6.6, 6.8, 6.7, 6.5, 6.6, 6.4, 6.6, 6.7, 6.6, 6.6],
        microbial: [31, 32, 33, 34, 36, 35, 37, 38, 39, 38, 40, 39.4],
        humidity: [64, 63, 62, 60, 59, 61, 60, 62, 63, 62, 61, 61.8],
      },
      '7d': {
        labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
        moisture: [41, 43, 45, 44, 48, 47, 46],
        ph: [6.5, 6.5, 6.6, 6.6, 6.7, 6.6, 6.6],
        microbial: [29, 31, 33, 35, 37, 38, 39.4],
        humidity: [65, 64, 62, 61, 60, 62, 61.8],
      },
      '30d': {
        labels: ['Wk 1', 'Wk 2', 'Wk 3', 'Wk 4'],
        moisture: [39, 42, 45, 46],
        ph: [6.4, 6.5, 6.6, 6.6],
        microbial: [26, 30, 35, 39.4],
        humidity: [66, 64, 63, 61.8],
      },
    },
    monitoringTrends: {
      '1d': {
        labels: ['12AM', '2AM', '4AM', '6AM', '8AM', '10AM', '12PM', '2PM', '4PM', '6PM', '8PM'],
        moisture: [50, 58, 66, 59, 49, 46, 51, 61, 69, 64, 54],
        ph: [40, 42, 45, 44, 39, 38, 42, 46, 45, 43, 44],
        temp: [23, 25, 30, 43, 62, 76, 73, 52, 36, 32, 28],
      },
      '1w': {
        labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
        moisture: [43, 47, 52, 49, 55, 51, 46],
        ph: [41, 42, 44, 44, 45, 44, 44],
        temp: [26, 27, 29, 30, 28, 28, 28.4],
      },
      '1m': {
        labels: ['May 1', 'May 7', 'May 14', 'May 21', 'May 28', 'Jun 4'],
        moisture: [40, 44, 49, 47, 51, 46],
        ph: [40, 41, 43, 43, 44, 44],
        temp: [25, 26, 28, 29, 30, 28.4],
      },
    },
  },
  {
    id: 'east-orchard',
    name: 'East Orchard',
    crop: 'Sugarcane',
    acres: 18,
    soilType: 'Red',
    latitude: 19.9975,
    longitude: 73.7898,
    locationLabel: 'Nashik, Maharashtra (IN)',
    soilTemp: 29.2,
    soilMoisture: 38.4,
    phLevel: 6.4,
    microbialActivity: 35.8,
    humidity: 58.1,
    batteryLevel: 79.0,
    signalStrength: 68.0,
    soilHealthScore: 84,
    pumpOn: false,
    autoIrrigation: true,
    moistureThreshold: 40,
    npk: { n: 94, p: 42, k: 89 },
    deltas: {
      moisture: '5.2%',
      moistureUp: false,
      ph: '1.4%',
      phUp: false,
      microbial: '22.4%',
      microbialUp: true,
      humidity: '3.1%',
      humidityUp: false,
    },
    iotSeries: {
      '24h': {
        labels: ['14:01', '13:01', '12:01', '11:01', '10:01', '08:46', '07:31', '06:16', '05:01', '03:46', '02:16'],
        moisture: [42, 41, 40, 43, 41, 39, 38, 40, 39, 37, 38, 41, 42, 39, 38, 37, 40, 39, 37, 38, 40, 39, 38, 38.4],
        ph: [6.4, 6.5, 6.4, 6.3, 6.4, 6.5, 6.4, 6.3, 6.4, 6.5, 6.4, 6.4, 6.5, 6.4, 6.3, 6.4, 6.5, 6.4, 6.4, 6.3, 6.4, 6.5, 6.4, 6.4],
        microbial: [29, 30, 31, 32, 33, 34, 35, 34, 36, 35, 36, 35.8],
        humidity: [61, 60, 59, 58, 57, 58, 59, 58, 57, 58, 59, 58.1],
      },
      '7d': {
        labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
        moisture: [43, 42, 41, 40, 39, 39, 38.4],
        ph: [6.5, 6.5, 6.4, 6.4, 6.4, 6.4, 6.4],
        microbial: [28, 30, 31, 33, 34, 35, 35.8],
        humidity: [62, 61, 60, 59, 59, 58, 58.1],
      },
      '30d': {
        labels: ['Wk 1', 'Wk 2', 'Wk 3', 'Wk 4'],
        moisture: [45, 43, 40, 38.4],
        ph: [6.6, 6.5, 6.4, 6.4],
        microbial: [27, 30, 33, 35.8],
        humidity: [63, 61, 59, 58.1],
      },
    },
    monitoringTrends: {
      '1d': {
        labels: ['12AM', '2AM', '4AM', '6AM', '8AM', '10AM', '12PM', '2PM', '4PM', '6PM', '8PM'],
        moisture: [44, 48, 52, 47, 42, 39, 38, 41, 45, 42, 38],
        ph: [39, 40, 41, 40, 38, 37, 39, 41, 40, 39, 40],
        temp: [25, 26, 31, 45, 64, 79, 76, 55, 39, 34, 29],
      },
      '1w': {
        labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
        moisture: [43, 42, 41, 40, 39, 39, 38],
        ph: [41, 41, 40, 40, 40, 40, 40],
        temp: [27, 28, 30, 31, 29, 29, 29.2],
      },
      '1m': {
        labels: ['May 1', 'May 7', 'May 14', 'May 21', 'May 28', 'Jun 4'],
        moisture: [46, 44, 42, 41, 39, 38],
        ph: [42, 41, 41, 40, 40, 40],
        temp: [26, 27, 29, 30, 30, 29.2],
      },
    },
  },
];

export interface CropPredictionDataset {
  id: string;
  label: string;
  area: string;
  totalVolume: string;
  yieldPerHa: string;
  pricePerTon: string;
  yieldPerAc: string;
  totalValue: string;
  forecastTotal: string;
  healthStatus: string;
  monthlyIndex: number[];
  peak1MonthIdx: number;
  peak1Value: number;
  peak2MonthIdx: number;
  peak2Value: number;
  stripMetrics: { label: string; value: number }[];
  kpis: {
    monthlyYield: string;
    estRevenue: string;
    revenueDelta: string;
    soilHealth: string;
    marketPrice: string;
    priceDelta: string;
    harvestIndex: string;
  };
}

export const CROP_PREDICTION_DATASETS: Record<string, CropPredictionDataset> = {
  'Corn & Soybeans': {
    id: 'corn-soy',
    label: 'Corn & Soybeans',
    area: '10,000 ha',
    totalVolume: '46,600 t',
    yieldPerHa: '4.58 t/ha',
    pricePerTon: '$102.00/t',
    yieldPerAc: '2.64 t/ac',
    totalValue: '$315.4M',
    forecastTotal: '3,111,000 t',
    healthStatus: '100% ok',
    monthlyIndex: [18, 44, 34, 94, 78, 26, 27, 91, 69, 28, 22, 26],
    peak1MonthIdx: 3,
    peak1Value: 94,
    peak2MonthIdx: 7,
    peak2Value: 91,
    stripMetrics: [
      { label: 'Growth Stage', value: 84 },
      { label: 'Crop Density', value: 91 },
      { label: 'Soil Moisture', value: 76 },
      { label: 'Sun Exposure', value: 88 },
      { label: 'Harvest Readiness', value: 79 },
    ],
    kpis: {
      monthlyYield: '+14.2 K t / mo',
      estRevenue: '$3,999,000',
      revenueDelta: '+25.8%',
      soilHealth: '4.5 / 5.0',
      marketPrice: '$343.10',
      priceDelta: '+7.4%',
      harvestIndex: '8.0 / 10.0',
    },
  },
  'Winter Wheat': {
    id: 'winter-wheat',
    label: 'Winter Wheat',
    area: '6,400 ha',
    totalVolume: '31,200 t',
    yieldPerHa: '4.88 t/ha',
    pricePerTon: '$118.50/t',
    yieldPerAc: '2.82 t/ac',
    totalValue: '$228.6M',
    forecastTotal: '2,480,000 t',
    healthStatus: '98% ok',
    monthlyIndex: [24, 38, 62, 88, 92, 54, 31, 45, 76, 61, 34, 29],
    peak1MonthIdx: 4,
    peak1Value: 92,
    peak2MonthIdx: 8,
    peak2Value: 76,
    stripMetrics: [
      { label: 'Growth Stage', value: 89 },
      { label: 'Crop Density', value: 86 },
      { label: 'Soil Moisture', value: 72 },
      { label: 'Sun Exposure', value: 91 },
      { label: 'Harvest Readiness', value: 85 },
    ],
    kpis: {
      monthlyYield: '+11.8 K t / mo',
      estRevenue: '$3,124,000',
      revenueDelta: '+19.2%',
      soilHealth: '4.7 / 5.0',
      marketPrice: '$289.40',
      priceDelta: '+5.1%',
      harvestIndex: '8.6 / 10.0',
    },
  },
  'Basmati Rice': {
    id: 'basmati-rice',
    label: 'Basmati Rice',
    area: '8,200 ha',
    totalVolume: '39,800 t',
    yieldPerHa: '4.85 t/ha',
    pricePerTon: '$164.00/t',
    yieldPerAc: '2.79 t/ac',
    totalValue: '$412.0M',
    forecastTotal: '2,890,000 t',
    healthStatus: '100% ok',
    monthlyIndex: [15, 22, 35, 58, 72, 86, 95, 89, 82, 64, 41, 25],
    peak1MonthIdx: 6,
    peak1Value: 95,
    peak2MonthIdx: 8,
    peak2Value: 82,
    stripMetrics: [
      { label: 'Growth Stage', value: 78 },
      { label: 'Crop Density', value: 93 },
      { label: 'Soil Moisture', value: 92 },
      { label: 'Sun Exposure', value: 81 },
      { label: 'Harvest Readiness', value: 68 },
    ],
    kpis: {
      monthlyYield: '+16.4 K t / mo',
      estRevenue: '$4,620,000',
      revenueDelta: '+31.4%',
      soilHealth: '4.6 / 5.0',
      marketPrice: '$418.00',
      priceDelta: '+9.8%',
      harvestIndex: '8.4 / 10.0',
    },
  },
};

export interface AdvisoryCrop {
  id: string;
  name: string;
  healthPct: number;
  growthStage: string;
  daysToHarvest: number;
  status: 'Excellent' | 'Good' | 'Monitor';
  summary: string;
  recommendations: {
    title: string;
    category: string;
    detail: string;
    priority: 'High' | 'Normal';
  }[];
}

export const ADVISORY_CROPS: AdvisoryCrop[] = [
  {
    id: 'wheat',
    name: 'Wheat',
    healthPct: 85,
    growthStage: 'Flowering',
    daysToHarvest: 45,
    status: 'Excellent',
    summary:
      'Wheat canopy in North Field is progressing smoothly through anthesis with balanced chlorophyll density and favorable soil moisture.',
    recommendations: [
      {
        title: 'Maintain Critical Flowering Moisture',
        category: 'Irrigation',
        detail: 'Keep root-zone moisture between 48% and 55% over the next 10 days to maximize grain set and prevent floret sterility.',
        priority: 'High',
      },
      {
        title: 'Foliar Potassium Supplement',
        category: 'Nutrition',
        detail: 'Apply 2% SOP (0-0-50) foliar spray during early morning hours to support starch translocation into developing kernels.',
        priority: 'Normal',
      },
      {
        title: 'Scout for Yellow Rust & Aphids',
        category: 'Crop Protection',
        detail: 'Inspect lower flag leaves after morning dew; humidity near 65% favors rust pustule development in dense stands.',
        priority: 'High',
      },
      {
        title: 'Pre-Harvest Moisture Calibration',
        category: 'Harvest Prep',
        detail: 'Begin tapering irrigation 18 days prior to combine entry so grain moisture settles uniformly near 13.5%.',
        priority: 'Normal',
      },
    ],
  },
  {
    id: 'rice',
    name: 'Rice',
    healthPct: 92,
    growthStage: 'Transplanting',
    daysToHarvest: 120,
    status: 'Excellent',
    summary:
      'Uniform seedling establishment following transplanting in West Plot with strong root anchoring and healthy tillering vigor.',
    recommendations: [
      {
        title: 'Shallow Standing Water Management',
        category: 'Irrigation',
        detail: 'Maintain 2–3 cm standing water during active tillering to suppress early weed emergence while oxygenating roots.',
        priority: 'High',
      },
      {
        title: 'First Nitrogen Top-Dressing',
        category: 'Nutrition',
        detail: 'Broadcast 35 kg/ha Urea mixed with neem-coated stabilizer 21 days after transplanting.',
        priority: 'High',
      },
      {
        title: 'Zinc Sulfate Micronutrient Check',
        category: 'Nutrition',
        detail: 'Monitor young leaf tips for bronzing; apply 0.5% ZnSO4 spray if slight chlorosis appears.',
        priority: 'Normal',
      },
      {
        title: 'Stem Borer Pheromone Traps',
        category: 'Crop Protection',
        detail: 'Install 5 pheromone traps per acre to track yellow stem borer moth counts during early vegetative growth.',
        priority: 'Normal',
      },
    ],
  },
  {
    id: 'cotton',
    name: 'Cotton',
    healthPct: 78,
    growthStage: 'Fruiting',
    daysToHarvest: 60,
    status: 'Good',
    summary:
      'Boll retention is steady at 78%, though mild afternoon heat stress warrants closer drip scheduling and sucking-pest monitoring.',
    recommendations: [
      {
        title: 'Pulse Drip Irrigation Cycles',
        category: 'Irrigation',
        detail: 'Split irrigation into two shorter 90-minute drip pulses to avoid boll shedding from midday evaporative demand.',
        priority: 'High',
      },
      {
        title: 'Boron & Magnesium Foliar Boost',
        category: 'Nutrition',
        detail: 'Apply chelated Boron + MgSO4 to improve boll wall integrity and reduce square drop.',
        priority: 'Normal',
      },
      {
        title: 'Whitefly & Bollworm Threshold Check',
        category: 'Crop Protection',
        detail: 'Check undersides of upper canopy leaves twice weekly; deploy neem oil spray if nymph count exceeds 6 per leaf.',
        priority: 'High',
      },
      {
        title: 'Canopy Topping Evaluation',
        category: 'Canopy Care',
        detail: 'Evaluate terminal shoot growth next week to redirect assimilates toward lower and mid-canopy bolls.',
        priority: 'Normal',
      },
    ],
  },
  {
    id: 'sugarcane',
    name: 'Sugarcane',
    healthPct: 88,
    growthStage: 'Growing',
    daysToHarvest: 90,
    status: 'Excellent',
    summary:
      'Grand growth phase shows vigorous internode elongation and strong cane stalk girth across East Orchard blocks.',
    recommendations: [
      {
        title: 'Deep Furrow Moisture Replenishment',
        category: 'Irrigation',
        detail: 'Schedule 25 mm irrigation cycle within 24 hours as East Orchard soil moisture has dipped to 38.4%.',
        priority: 'High',
      },
      {
        title: 'Earthing-Up & Trash Mulching',
        category: 'Soil Care',
        detail: 'Complete light earthing-up around root crowns and retain dry leaf trash in furrows to cut evaporation by 22%.',
        priority: 'Normal',
      },
      {
        title: 'Potash Application for Sugar Accumulation',
        category: 'Nutrition',
        detail: 'Side-dress 40 kg/ha MOP to bolster stalk strength and elevate Brix sucrose content ahead of maturation.',
        priority: 'Normal',
      },
      {
        title: 'Internode Borer Scouting',
        category: 'Crop Protection',
        detail: 'Release Trichogramma egg cards at recommended intervals to keep borer infestation below 2%.',
        priority: 'Normal',
      },
    ],
  },
];

export interface FertilizerInput {
  temperature: number;
  humidity: number;
  moisture: number;
  nitrogen: number;
  phosphorous: number;
  potassium: number;
  soilType: 'Sandy' | 'Loamy' | 'Black' | 'Red' | 'Clayey';
  cropType: 'Maize' | 'Wheat' | 'Rice' | 'Cotton' | 'Sugarcane' | 'Millet' | 'Pulses';
}

export interface FertilizerResult {
  fertilizer: string;
  confidence: 'High' | 'Medium';
  explanation: string;
  dosageKgPerHa: number;
  nDeficit: number;
  pDeficit: number;
  kDeficit: number;
  schedule: string;
}

const CROP_TARGETS: Record<FertilizerInput['cropType'], { n: number; p: number; k: number }> = {
  Maize: { n: 120, p: 45, k: 40 },
  Wheat: { n: 110, p: 50, k: 40 },
  Rice: { n: 125, p: 55, k: 50 },
  Cotton: { n: 100, p: 50, k: 60 },
  Sugarcane: { n: 150, p: 65, k: 80 },
  Millet: { n: 75, p: 35, k: 30 },
  Pulses: { n: 35, p: 60, k: 40 },
};

export function calculateFertilizerRecommendation(input: FertilizerInput): FertilizerResult {
  const target = CROP_TARGETS[input.cropType];
  const nDeficit = Math.max(0, target.n - input.nitrogen);
  const pDeficit = Math.max(0, target.p - input.phosphorous);
  const kDeficit = Math.max(0, target.k - input.potassium);

  const deficits: string[] = [];
  if (nDeficit > 0) deficits.push(`Nitrogen deficit: ${nDeficit} kg/ha`);
  if (pDeficit > 0) deficits.push(`Phosphorous deficit: ${pDeficit} kg/ha`);
  if (kDeficit > 0) deficits.push(`Potassium deficit: ${kDeficit} kg/ha`);

  let fertilizer = '17-17-17 Balanced NPK';
  let dosageKgPerHa = 95;
  let schedule = 'Apply 50% as basal dose at sowing and 50% after 30 days.';

  if (nDeficit === 0 && pDeficit === 0 && kDeficit === 0) {
    fertilizer = 'Organic Compost / Maintenance Bio-Fertilizer';
    dosageKgPerHa = 40;
    schedule = 'Soil NPK levels meet crop demand. Apply light organic top-dressing only if foliar vigor dips.';
  } else if (nDeficit >= pDeficit * 2 && nDeficit >= kDeficit * 2 && nDeficit >= 30) {
    fertilizer = 'Urea';
    dosageKgPerHa = Math.round(nDeficit * 2.17);
    schedule = `Split into 2 equal top-dressings (${Math.round(dosageKgPerHa / 2)} kg/ha each) right after light irrigation in ${input.soilType} soil.`;
  } else if (pDeficit > nDeficit && pDeficit >= kDeficit) {
    fertilizer = 'DAP (18-46-0)';
    dosageKgPerHa = Math.round(pDeficit * 2.17);
    schedule = 'Band-place 5 cm below seed depth prior to irrigation for maximum root phosphorus uptake.';
  } else if (kDeficit > nDeficit && kDeficit > pDeficit) {
    fertilizer = 'MOP (Muriate of Potash 0-0-60)';
    dosageKgPerHa = Math.round(kDeficit * 1.67);
    schedule = 'Incorporate evenly into topsoil before active flowering/fruiting stage.';
  } else if (nDeficit > 25 && pDeficit > 15 && kDeficit <= 15) {
    fertilizer = '28-28-0 Complex';
    dosageKgPerHa = Math.round(((nDeficit + pDeficit) / 2) * 3.1);
    schedule = 'Apply as basal dose with light soil incorporation while moisture is above 35%.';
  } else if (pDeficit > 20 && nDeficit > 15 && kDeficit > 15) {
    fertilizer = '14-35-14 NPK Complex';
    dosageKgPerHa = Math.round(((nDeficit + pDeficit + kDeficit) / 3) * 2.8);
    schedule = 'Broadcast evenly before planting or incorporate into inter-row bands.';
  } else {
    fertilizer = '20-20-0-13 (Ammonium Phosphate Sulfate)';
    dosageKgPerHa = Math.round(Math.max(nDeficit, pDeficit, 25) * 2.5);
    schedule = 'Apply during early vegetative growth; avoid broadcasting on dry crusted soil.';
  }

  const explanation =
    deficits.length > 0
      ? `Deficiencies detected: ${deficits.join(' · ')}`
      : 'All primary macronutrients (N, P, K) are within target thresholds for this crop.';

  const confidence: 'High' | 'Medium' =
    input.moisture >= 20 && input.temperature >= 12 && input.temperature <= 38 ? 'High' : 'Medium';

  return {
    fertilizer,
    confidence,
    explanation,
    dosageKgPerHa,
    nDeficit,
    pDeficit,
    kDeficit,
    schedule,
  };
}
