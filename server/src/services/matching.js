// ABO/Rh red-cell screening reference transcribed from Canadian Blood Services.
// This is a potential-contact filter only, not transfusion compatibility clearance.
export const RBC_DONORS_BY_RECIPIENT={
  'O-':['O-'],'O+':['O-','O+'],'A-':['O-','A-'],'A+':['O-','O+','A-','A+'],
  'B-':['O-','B-'],'B+':['O-','O+','B-','B+'],
  'AB-':['O-','A-','B-','AB-'],'AB+':['O-','O+','A-','A+','B-','B+','AB-','AB+']
};
export const MATCH_REFERENCE='https://www.blood.ca/en/hospital-services/inventory-ordering/ordering/compatibility-and-substitutions';
export function preliminaryCooldownPassed(lastDonation,now=Date.now(),minimumDays=90){if(!lastDonation)return true;const age=(now-new Date(lastDonation).getTime())/86400000;return Number.isFinite(age)&&age>=minimumDays}
