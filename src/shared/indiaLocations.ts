export interface SeedStateDef {
  code: string;
  name: string;
  unionTerritory: boolean;
}

export interface SeedCityDef {
  id: string;
  stateName: string;
  cityName: string;
  major: boolean;
}

export const INDIAN_STATES: readonly SeedStateDef[] = [
  { code: 'AP', name: 'Andhra Pradesh', unionTerritory: false },
  { code: 'AR', name: 'Arunachal Pradesh', unionTerritory: false },
  { code: 'AS', name: 'Assam', unionTerritory: false },
  { code: 'BR', name: 'Bihar', unionTerritory: false },
  { code: 'CG', name: 'Chhattisgarh', unionTerritory: false },
  { code: 'GA', name: 'Goa', unionTerritory: false },
  { code: 'GJ', name: 'Gujarat', unionTerritory: false },
  { code: 'HR', name: 'Haryana', unionTerritory: false },
  { code: 'HP', name: 'Himachal Pradesh', unionTerritory: false },
  { code: 'JH', name: 'Jharkhand', unionTerritory: false },
  { code: 'KA', name: 'Karnataka', unionTerritory: false },
  { code: 'KL', name: 'Kerala', unionTerritory: false },
  { code: 'MP', name: 'Madhya Pradesh', unionTerritory: false },
  { code: 'MH', name: 'Maharashtra', unionTerritory: false },
  { code: 'MN', name: 'Manipur', unionTerritory: false },
  { code: 'ML', name: 'Meghalaya', unionTerritory: false },
  { code: 'MZ', name: 'Mizoram', unionTerritory: false },
  { code: 'NL', name: 'Nagaland', unionTerritory: false },
  { code: 'OD', name: 'Odisha', unionTerritory: false },
  { code: 'PB', name: 'Punjab', unionTerritory: false },
  { code: 'RJ', name: 'Rajasthan', unionTerritory: false },
  { code: 'SK', name: 'Sikkim', unionTerritory: false },
  { code: 'TN', name: 'Tamil Nadu', unionTerritory: false },
  { code: 'TS', name: 'Telangana', unionTerritory: false },
  { code: 'TR', name: 'Tripura', unionTerritory: false },
  { code: 'UP', name: 'Uttar Pradesh', unionTerritory: false },
  { code: 'UK', name: 'Uttarakhand', unionTerritory: false },
  { code: 'WB', name: 'West Bengal', unionTerritory: false },
  { code: 'AN', name: 'Andaman and Nicobar Islands', unionTerritory: true },
  { code: 'CH', name: 'Chandigarh', unionTerritory: true },
  { code: 'DN', name: 'Dadra and Nagar Haveli and Daman and Diu', unionTerritory: true },
  { code: 'DL', name: 'Delhi', unionTerritory: true },
  { code: 'JK', name: 'Jammu and Kashmir', unionTerritory: true },
  { code: 'LA', name: 'Ladakh', unionTerritory: true },
  { code: 'LD', name: 'Lakshadweep', unionTerritory: true },
  { code: 'PY', name: 'Puducherry', unionTerritory: true },
];

export const SEEDED_INDIAN_CITIES: readonly SeedCityDef[] = [
  // Karnataka
  { id: 'city-ka-blr', stateName: 'Karnataka', cityName: 'Bengaluru', major: true },
  { id: 'city-ka-mys', stateName: 'Karnataka', cityName: 'Mysuru', major: true },
  { id: 'city-ka-mng', stateName: 'Karnataka', cityName: 'Mangaluru', major: true },
  { id: 'city-ka-hub', stateName: 'Karnataka', cityName: 'Hubballi', major: true },
  { id: 'city-ka-bel', stateName: 'Karnataka', cityName: 'Belagavi', major: true },
  // Maharashtra
  { id: 'city-mh-bom', stateName: 'Maharashtra', cityName: 'Mumbai', major: true },
  { id: 'city-mh-pnq', stateName: 'Maharashtra', cityName: 'Pune', major: true },
  { id: 'city-mh-nag', stateName: 'Maharashtra', cityName: 'Nagpur', major: true },
  { id: 'city-mh-nsk', stateName: 'Maharashtra', cityName: 'Nashik', major: true },
  { id: 'city-mh-klh', stateName: 'Maharashtra', cityName: 'Kolhapur', major: true },
  // Delhi
  { id: 'city-dl-del', stateName: 'Delhi', cityName: 'New Delhi', major: true },
  // Telangana
  { id: 'city-ts-hyd', stateName: 'Telangana', cityName: 'Hyderabad', major: true },
  { id: 'city-ts-wgl', stateName: 'Telangana', cityName: 'Warangal', major: true },
  // Tamil Nadu
  { id: 'city-tn-maa', stateName: 'Tamil Nadu', cityName: 'Chennai', major: true },
  { id: 'city-tn-cjb', stateName: 'Tamil Nadu', cityName: 'Coimbatore', major: true },
  { id: 'city-tn-ixm', stateName: 'Tamil Nadu', cityName: 'Madurai', major: true },
  // Kerala
  { id: 'city-kl-cok', stateName: 'Kerala', cityName: 'Kochi', major: true },
  { id: 'city-kl-trv', stateName: 'Kerala', cityName: 'Thiruvananthapuram', major: true },
  { id: 'city-kl-ccj', stateName: 'Kerala', cityName: 'Kozhikode', major: true },
  // Andhra Pradesh
  { id: 'city-ap-vtz', stateName: 'Andhra Pradesh', cityName: 'Visakhapatnam', major: true },
  { id: 'city-ap-vga', stateName: 'Andhra Pradesh', cityName: 'Vijayawada', major: true },
  { id: 'city-ap-tir', stateName: 'Andhra Pradesh', cityName: 'Tirupati', major: true },
  // Goa
  { id: 'city-ga-pan', stateName: 'Goa', cityName: 'Panaji', major: true },
  { id: 'city-ga-mrg', stateName: 'Goa', cityName: 'Margao', major: true },
  // Gujarat
  { id: 'city-gj-amd', stateName: 'Gujarat', cityName: 'Ahmedabad', major: true },
  { id: 'city-gj-stv', stateName: 'Gujarat', cityName: 'Surat', major: true },
  { id: 'city-gj-bdq', stateName: 'Gujarat', cityName: 'Vadodara', major: true },
  // Rajasthan
  { id: 'city-rj-jai', stateName: 'Rajasthan', cityName: 'Jaipur', major: true },
  { id: 'city-rj-udr', stateName: 'Rajasthan', cityName: 'Udaipur', major: true },
  { id: 'city-rj-jdh', stateName: 'Rajasthan', cityName: 'Jodhpur', major: true },
  // Uttar Pradesh
  { id: 'city-up-lko', stateName: 'Uttar Pradesh', cityName: 'Lucknow', major: true },
  { id: 'city-up-noi', stateName: 'Uttar Pradesh', cityName: 'Noida', major: true },
  { id: 'city-up-knu', stateName: 'Uttar Pradesh', cityName: 'Kanpur', major: true },
  { id: 'city-up-vns', stateName: 'Uttar Pradesh', cityName: 'Varanasi', major: true },
  // West Bengal
  { id: 'city-wb-ccu', stateName: 'West Bengal', cityName: 'Kolkata', major: true },
  { id: 'city-wb-ixb', stateName: 'West Bengal', cityName: 'Siliguri', major: true },
  // Madhya Pradesh
  { id: 'city-mp-bho', stateName: 'Madhya Pradesh', cityName: 'Bhopal', major: true },
  { id: 'city-mp-idr', stateName: 'Madhya Pradesh', cityName: 'Indore', major: true },
  { id: 'city-mp-jbp', stateName: 'Madhya Pradesh', cityName: 'Jabalpur', major: true },
  { id: 'city-mp-gwl', stateName: 'Madhya Pradesh', cityName: 'Gwalior', major: true },
  // Punjab
  { id: 'city-pb-chd', stateName: 'Punjab', cityName: 'Chandigarh', major: true },
  { id: 'city-pb-atq', stateName: 'Punjab', cityName: 'Amritsar', major: true },
  { id: 'city-pb-luh', stateName: 'Punjab', cityName: 'Ludhiana', major: true },
  // Haryana
  { id: 'city-hr-ggn', stateName: 'Haryana', cityName: 'Gurugram', major: true },
  { id: 'city-hr-fdb', stateName: 'Haryana', cityName: 'Faridabad', major: true },
  { id: 'city-hr-pck', stateName: 'Haryana', cityName: 'Panchkula', major: true },
  // Odisha
  { id: 'city-od-bbi', stateName: 'Odisha', cityName: 'Bhubaneswar', major: true },
  { id: 'city-od-ctc', stateName: 'Odisha', cityName: 'Cuttack', major: true },
  // Bihar
  { id: 'city-br-pat', stateName: 'Bihar', cityName: 'Patna', major: true },
  { id: 'city-br-gay', stateName: 'Bihar', cityName: 'Gaya', major: true },
  // Assam
  { id: 'city-as-gau', stateName: 'Assam', cityName: 'Guwahati', major: true },
  { id: 'city-as-dib', stateName: 'Assam', cityName: 'Dibrugarh', major: true },
  // Himachal Pradesh
  { id: 'city-hp-slv', stateName: 'Himachal Pradesh', cityName: 'Shimla', major: true },
  { id: 'city-hp-mnl', stateName: 'Himachal Pradesh', cityName: 'Manali', major: true },
  // Uttarakhand
  { id: 'city-uk-ded', stateName: 'Uttarakhand', cityName: 'Dehradun', major: true },
  { id: 'city-uk-rsk', stateName: 'Uttarakhand', cityName: 'Rishikesh', major: true },
  // Jammu and Kashmir
  { id: 'city-jk-sxr', stateName: 'Jammu and Kashmir', cityName: 'Srinagar', major: true },
  { id: 'city-jk-ixj', stateName: 'Jammu and Kashmir', cityName: 'Jammu', major: true },
  // Remaining States & Union Territories
  { id: 'city-ar-ita', stateName: 'Arunachal Pradesh', cityName: 'Itanagar', major: true },
  { id: 'city-cg-rpr', stateName: 'Chhattisgarh', cityName: 'Raipur', major: true },
  { id: 'city-cg-bsp', stateName: 'Chhattisgarh', cityName: 'Bilaspur', major: true },
  { id: 'city-jh-ixr', stateName: 'Jharkhand', cityName: 'Ranchi', major: true },
  { id: 'city-jh-ixw', stateName: 'Jharkhand', cityName: 'Jamshedpur', major: true },
  { id: 'city-mn-imf', stateName: 'Manipur', cityName: 'Imphal', major: true },
  { id: 'city-ml-shl', stateName: 'Meghalaya', cityName: 'Shillong', major: true },
  { id: 'city-mz-ajl', stateName: 'Mizoram', cityName: 'Aizawl', major: true },
  { id: 'city-nl-khm', stateName: 'Nagaland', cityName: 'Kohima', major: true },
  { id: 'city-nl-dmu', stateName: 'Nagaland', cityName: 'Dimapur', major: true },
  { id: 'city-sk-gkt', stateName: 'Sikkim', cityName: 'Gangtok', major: true },
  { id: 'city-tr-ixa', stateName: 'Tripura', cityName: 'Agartala', major: true },
  { id: 'city-an-ixz', stateName: 'Andaman and Nicobar Islands', cityName: 'Port Blair', major: true },
  { id: 'city-ch-chd', stateName: 'Chandigarh', cityName: 'Chandigarh', major: true },
  { id: 'city-dn-slv', stateName: 'Dadra and Nagar Haveli and Daman and Diu', cityName: 'Silvassa', major: true },
  { id: 'city-dn-dmn', stateName: 'Dadra and Nagar Haveli and Daman and Diu', cityName: 'Daman', major: true },
  { id: 'city-la-ixl', stateName: 'Ladakh', cityName: 'Leh', major: true },
  { id: 'city-ld-agx', stateName: 'Lakshadweep', cityName: 'Kavaratti', major: true },
  { id: 'city-py-pny', stateName: 'Puducherry', cityName: 'Puducherry', major: true },
];

export function inferStateFromCity(city: string): string {
  const lower = city.trim().toLowerCase();
  if (lower === 'bangalore') return 'Karnataka';
  if (lower === 'delhi') return 'Delhi';
  const matched = SEEDED_INDIAN_CITIES.find((c) => c.cityName.toLowerCase() === lower);
  return matched ? matched.stateName : 'Karnataka';
}
