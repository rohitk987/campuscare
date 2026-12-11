export type OrganisationRole = 'admin' | 'verifier' | 'technician' | 'reporter' | string;

export interface Organisation {
  id: string;
  name: string;
  type: string;
  color: string;
  demo: number;
  max_accuracy: number;
  response_hours: number;
  emergency_contact: string;
  identifier_label: string;
}

export interface Member {
  id: string;
  org_id: string;
  user_id: string | null;
  email: string;
  name: string;
  role: OrganisationRole;
  site_scope: string;
  active: number;
  /** 1 when an administrator let this reporter sign in without being on the student list. */
  direct_sign_in?: number;
  /** True for the main administrator (BMSIT_ADMIN_EMAIL), who alone appoints, changes or removes administrators. Set by the server. */
  main?: boolean;
  faculty?: number;
}

export interface Site {
  id: string;
  org_id: string;
  name: string;
  latitude: number | null;
  longitude: number | null;
  radius: number;
  enabled: number;
}

export interface Building {
  id: string;
  org_id: string;
  site_id: string;
  name: string;
  latitude: number | null;
  longitude: number | null;
  radius: number;
  footprint_key?: string | null;
  confident?: boolean;
}

export interface Floor {
  id: string;
  building_id: string;
  name: string;
}

export interface Location {
  id: string;
  org_id: string;
  building_id: string;
  floor: string;
  name: string;
  private: number;
  kind?: string;
  faculty_only?: number;
}

export interface Complaint {
  id: string;
  org_id: string;
  site_id: string;
  location_id: string;
  reporter_id: string;
  reporter_name: string;
  ticket_no: string;
  title: string;
  description: string;
  item: string;
  category: string;
  priority: string;
  verification: string;
  status: string;
  assignee_id: string | null;
  duplicate_id: string | null;
  reopen: string;
  visibility: string;
  session_id: string | null;
  demo: number;
  created_at: number;
  updated_at: number;
  resolved_at: number | null;
  resolved_by?: string | null;
  version: number;
  building: string;
  floor: string;
  room: string;
  site: string;
  own?: boolean;
  can_view_evidence?: boolean;
  assignee_name?: string | null;
  priority_score?: number;
  priority_band?: 'Critical' | 'High' | 'Medium' | 'Low';
  has_photo?: boolean;
}

export interface Notification {
  id: string;
  complaint_id: string;
  message: string;
  created_at: number;
  read_at: number | null;
}

export interface CampusIdentity {
  id: string;
  name: string;
  email: string;
}

export interface Workspace {
  sites: Site[];
  buildings: Building[];
  locations: Location[];
  floors?: Floor[];
  tickets: Complaint[];
  members: Member[];
  member: Member;
  notifications: Notification[];
  following: string[];
  categories: string[];
  accessIdentity: { id: string; email: string };
}

export interface ApiError extends Error {
  status: number;
}

export interface AdminDialogConfig {
  type: 'organisation' | 'site' | 'building' | 'location' | 'floor' | 'member';
  record?: AdminDialogRecord;
  buildingId?: string;
  floorId?: string;
}

export interface AdminDialogRecord {
  id?: string;
  name?: string;
  latitude?: number | null;
  longitude?: number | null;
  radius?: number;
  footprint_key?: string | null;
  enabled?: number;
  site_id?: string;
  floor?: string;
  private?: number;
  building_id?: string;
  kind?: string;
  faculty_only?: number;
  email?: string;
  role?: string;
  site_scope?: string;
  active?: number;
  direct_sign_in?: number;
  faculty?: number;
}

export interface AccessCohort {
  id: string;
  name: string;
  admission_year: number;
  starts_at: number;
  ends_at: number;
  active: number;
}

export interface StudentAccessRecord {
  id: string;
  name: string;
  email: string;
  usn: string;
  cohort_id: string;
  cohort_name: string;
  status: string;
}

export interface StudentAccessData {
  cohorts: AccessCohort[];
  students: StudentAccessRecord[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}

export interface StudentAccessEditorRecord {
  type: 'cohort' | 'student';
  id?: string;
  name: string;
  admissionYear?: number;
  starts?: string;
  ends?: string;
  active?: boolean;
  email?: string;
  usn?: string;
  cohortId?: string;
  status?: string;
}

export interface DetailEvent {
  id: string;
  action: string;
  actor: string;
  note: string;
  created_at: number;
}

export interface ComplaintEvidence {
  latitude: number;
  longitude: number;
  accuracy: number;
  captured_at: number;
  received_at: number;
  available: boolean;
}

export interface ComplaintDetail {
  ticket: Complaint;
  events: DetailEvent[];
  evidence: ComplaintEvidence | null;
  own: boolean;
  /** Reviewers only: the algorithms' reading of this complaint. */
  analysis?: TicketAnalysis | null;
}

export interface TicketAnalysis {
  priority: import('./algorithms').PriorityResult;
  credibility: import('./algorithms').Credibility;
  duplicates: (import('./algorithms').DuplicateMatch & { ticketNo: string; title: string; status: string })[];
  reuse: { id: string; ticketNo: string; distance: number }[];
  suggestion: import('./algorithms').AssignmentSuggestion | null;
  photoHash: string | null;
}

export type WorkspaceInsights = ReturnType<typeof import('./insights').workspaceInsights>;

export interface ReportSessionResponse {
  sessionId: string;
  candidates: Building[];
}

export interface PhotoEvidenceResponse {
  accuracy: number;
  receivedAt: number;
}

export interface SubmittedComplaintResponse {
  id: string;
}
