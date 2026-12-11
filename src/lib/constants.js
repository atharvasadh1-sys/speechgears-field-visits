export const VISIT_TYPES = [
  { value: 'new_centre', label: 'New Centre' },
  { value: 'existing_centre', label: 'Existing Centre' },
  { value: 'doctor_visit', label: 'Doctor Visit' },
  { value: 'hospital_visit', label: 'Hospital Visit' },
  { value: 'follow_up', label: 'Follow-up Visit' },
];
export const visitTypeLabel = (v) => VISIT_TYPES.find((t) => t.value === v)?.label || v || '—';

export const STATUSES = {
  verified: { label: 'Verified', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200', dot: '#059669' },
  needs_review: { label: 'Needs Review', cls: 'bg-amber-50 text-amber-700 ring-amber-200', dot: '#d97706' },
  suspicious: { label: 'Suspicious', cls: 'bg-red-50 text-red-700 ring-red-200', dot: '#dc2626' },
  rejected: { label: 'Rejected', cls: 'bg-slate-200 text-slate-700 ring-slate-300', dot: '#475569' },
  draft: { label: 'Incomplete', cls: 'bg-slate-50 text-slate-500 ring-slate-200', dot: '#94a3b8' },
};
export const REVIEW_STATUSES = ['verified', 'needs_review', 'suspicious', 'rejected'];

export const SEVERITY = {
  high: { label: 'High', cls: 'bg-red-50 text-red-700 border-red-200' },
  medium: { label: 'Medium', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  low: { label: 'Low', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
  info: { label: 'Info', cls: 'bg-slate-50 text-slate-600 border-slate-200' },
};

export const PURPOSES = [
  'Product demonstration', 'Introduction / first meeting', 'Order follow-up', 'Training',
  'Payment collection', 'Complaint / service', 'Relationship visit',
];

export const INDIAN_STATES = [
  'Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh',
  'Chhattisgarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana',
  'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep',
  'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Puducherry',
  'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand',
  'West Bengal',
];

export const ACCURACY_WARN_M = 100;
