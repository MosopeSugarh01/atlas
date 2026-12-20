export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type OrganizationStatus = "active" | "suspended" | "archived";
export type ProfileStatus = "active" | "suspended" | "archived" | "invited";
export type DepartmentStatus = "active" | "archived";
export type EmploymentStatus = "invited" | "onboarding" | "active" | "suspended" | "offboarded";
export type EmploymentType = "full_time" | "part_time" | "contract" | "intern";
export type OnboardingTemplateStatus = "active" | "archived";
export type OnboardingAssignmentStatus = "in_progress" | "completed" | "cancelled";
export type OnboardingItemType = "task" | "document";
export type OnboardingItemStatus =
  | "pending"
  | "completed"
  | "submitted"
  | "approved"
  | "revision_requested";
export type LeaveTypeStatus = "active" | "archived";
export type LeaveRequestStatus = "pending" | "approved" | "rejected" | "cancelled";
export type LeaveRequestEventAction =
  | "submitted"
  | "approved"
  | "rejected"
  | "cancelled"
  | "overridden";
export type HrRequestCategoryStatus = "active" | "archived";
export type HrRequestStatus = "pending" | "in_review" | "processing" | "completed" | "rejected";
export type HrRequestEventAction = "submitted" | "assigned" | "status_changed" | "attachment_added";
export type KnowledgeDocumentStatus = "active" | "archived";
export type KnowledgeAccessLevel = "organization" | "department" | "role" | "hr";
export type AnnouncementAudience = "organization" | "department" | "role";
export type AnnouncementStatus = "draft" | "scheduled" | "published" | "archived";
export type AnnouncementPriority = "normal" | "critical";
export type NotificationType = "announcement" | "leave" | "hr_request" | "onboarding";
export type NotificationEmailStatus = "pending" | "sent" | "skipped" | "failed";

export type RoleType = "organization_admin" | "hr_admin" | "manager" | "employee";

export type Organization = {
  id: string;
  name: string;
  slug: string;
  logo_url: string | null;
  industry: string | null;
  country: string | null;
  timezone: string;
  status: OrganizationStatus;
  created_at: string;
  updated_at: string;
};

export type Profile = {
  id: string;
  organization_id: string | null;
  email: string;
  first_name: string | null;
  last_name: string | null;
  avatar_url: string | null;
  role: RoleType;
  status: ProfileStatus;
  created_at: string;
  updated_at: string;
};

export type Department = {
  id: string;
  organization_id: string;
  name: string;
  description: string | null;
  department_head_id: string | null;
  status: DepartmentStatus;
  created_at: string;
  updated_at: string;
};

export type Employee = {
  id: string;
  organization_id: string;
  user_id: string | null;
  employee_number: string | null;
  first_name: string;
  last_name: string;
  email: string;
  phone: string | null;
  address: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  job_title: string | null;
  department_id: string | null;
  manager_id: string | null;
  employment_type: EmploymentType;
  employment_status: EmploymentStatus;
  start_date: string | null;
  created_at: string;
  updated_at: string;
};

export type LeaveType = {
  id: string;
  organization_id: string;
  name: string;
  annual_days: number;
  carries_over: boolean;
  max_carry_over: number;
  requires_approval: boolean;
  status: LeaveTypeStatus;
  created_at: string;
  updated_at: string;
};

export type LeaveHoliday = {
  id: string;
  organization_id: string;
  holiday_date: string;
  name: string;
  created_at: string;
  updated_at: string;
};

export type LeaveBalance = {
  id: string;
  organization_id: string;
  employee_id: string;
  leave_type_id: string;
  year: number;
  allocated: number;
  used: number;
  pending: number;
  carried_over: number;
  created_at: string;
  updated_at: string;
};

export type LeaveRequest = {
  id: string;
  organization_id: string;
  employee_id: string;
  leave_type_id: string;
  start_date: string;
  end_date: string;
  duration_days: number;
  reason: string | null;
  status: LeaveRequestStatus;
  approver_id: string | null;
  reviewer_comment: string | null;
  reviewed_at: string | null;
  reviewed_by: string | null;
  created_at: string;
  updated_at: string;
};

export type LeaveRequestEvent = {
  id: string;
  organization_id: string;
  request_id: string;
  actor_employee_id: string | null;
  action: LeaveRequestEventAction;
  from_status: string | null;
  to_status: string;
  comment: string | null;
  created_at: string;
};

export type HrRequestCategory = {
  id: string;
  organization_id: string;
  name: string;
  status: HrRequestCategoryStatus;
  created_at: string;
  updated_at: string;
};

export type HrRequest = {
  id: string;
  organization_id: string;
  requester_id: string;
  category_id: string;
  subject: string;
  description: string;
  status: HrRequestStatus;
  assigned_hr_id: string | null;
  resolution_notes: string | null;
  created_at: string;
  updated_at: string;
};

export type HrRequestAttachment = {
  id: string;
  organization_id: string;
  request_id: string;
  requester_id: string;
  storage_path: string;
  file_name: string;
  file_size: number;
  content_type: string;
  created_at: string;
};

export type HrRequestEvent = {
  id: string;
  organization_id: string;
  request_id: string;
  actor_employee_id: string | null;
  action: HrRequestEventAction;
  from_status: string | null;
  to_status: string | null;
  comment: string | null;
  created_at: string;
};

export type KnowledgeDocument = {
  id: string;
  organization_id: string;
  title: string;
  category: string;
  access_level: KnowledgeAccessLevel;
  department_id: string | null;
  allowed_roles: string[];
  owner_employee_id: string | null;
  status: KnowledgeDocumentStatus;
  current_version: number;
  current_version_id: string | null;
  created_at: string;
  updated_at: string;
};

export type KnowledgeDocumentVersion = {
  id: string;
  organization_id: string;
  document_id: string;
  version_number: number;
  storage_path: string;
  file_name: string;
  file_size: number;
  content_type: string;
  uploaded_by: string | null;
  created_at: string;
};

export type Announcement = {
  id: string;
  organization_id: string;
  title: string;
  body: string;
  audience_type: AnnouncementAudience;
  department_id: string | null;
  allowed_roles: string[];
  status: AnnouncementStatus;
  priority: AnnouncementPriority;
  publish_at: string | null;
  published_at: string | null;
  expires_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type Notification = {
  id: string;
  organization_id: string;
  recipient_profile_id: string;
  type: NotificationType;
  title: string;
  body: string;
  href: string | null;
  priority: AnnouncementPriority;
  read_at: string | null;
  email_status: NotificationEmailStatus;
  created_at: string;
};

export type NotificationPreference = {
  profile_id: string;
  organization_id: string;
  in_app: boolean;
  email: boolean;
  updated_at: string;
};

export type AuditLog = {
  id: string;
  organization_id: string;
  actor_id: string | null;
  action: string;
  resource_target: string;
  metadata_json: Json;
  created_at: string;
};

export type KnowledgeChunk = {
  id: string;
  organization_id: string;
  document_id: string;
  version_id: string;
  chunk_index: number;
  content_text: string;
  permission_scope: Json;
  created_at: string;
};

export type AiChatSession = {
  id: string;
  organization_id: string;
  profile_id: string;
  title: string;
  created_at: string;
  updated_at: string;
};

export type AiChatMessage = {
  id: string;
  organization_id: string;
  session_id: string;
  profile_id: string;
  role: "user" | "assistant";
  content: string;
  citations: Json;
  created_at: string;
};

export type AiPendingAction = {
  id: string;
  organization_id: string;
  profile_id: string;
  session_id: string;
  action_type: "leave_request" | "announcement_publish";
  payload: Json;
  status: "pending" | "confirmed" | "cancelled";
  created_at: string;
  resolved_at: string | null;
};

export type Role = {
  id: string;
  organization_id: string | null;
  name: string;
  description: string | null;
  is_system_role: boolean;
  created_at: string;
  updated_at: string;
};

export type Permission = {
  id: string;
  key: string;
  description: string | null;
  created_at: string;
};

export type RolePermission = {
  role_id: string;
  permission_id: string;
};

export type ProfileRole = {
  profile_id: string;
  role_id: string;
};

export type OnboardingTemplate = {
  id: string;
  organization_id: string;
  name: string;
  description: string | null;
  status: OnboardingTemplateStatus;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type OnboardingTemplateItem = {
  id: string;
  organization_id: string;
  template_id: string;
  title: string;
  description: string | null;
  item_type: OnboardingItemType;
  required: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

export type OnboardingAssignment = {
  id: string;
  organization_id: string;
  employee_id: string;
  template_id: string | null;
  template_name: string;
  status: OnboardingAssignmentStatus;
  progress_percent: number;
  started_at: string;
  completed_at: string | null;
  completed_by: string | null;
  last_reminded_at: string | null;
  created_at: string;
  updated_at: string;
};

export type OnboardingAssignmentItem = {
  id: string;
  organization_id: string;
  assignment_id: string;
  employee_id: string;
  title: string;
  description: string | null;
  item_type: OnboardingItemType;
  required: boolean;
  sort_order: number;
  status: OnboardingItemStatus;
  review_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  storage_path: string | null;
  file_name: string | null;
  file_size: number | null;
  content_type: string | null;
  uploaded_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type OnboardingReminder = {
  id: string;
  organization_id: string;
  assignment_id: string;
  employee_id: string;
  outstanding_count: number;
  created_at: string;
  acknowledged_at: string | null;
};

export type Database = {
  public: {
    Tables: {
      organizations: {
        Row: Organization & { [key: string]: any };
        Insert: {
          id?: string;
          name: string;
          slug: string;
          logo_url?: string | null;
          industry?: string | null;
          country?: string | null;
          timezone?: string;
          status?: OrganizationStatus;
          created_at?: string;
          updated_at?: string;
          [key: string]: any;
        };
        Update: {
          id?: string;
          name?: string;
          slug?: string;
          logo_url?: string | null;
          industry?: string | null;
          country?: string | null;
          timezone?: string;
          status?: OrganizationStatus;
          created_at?: string;
          updated_at?: string;
          [key: string]: any;
        };
        Relationships: any[];
      };
      profiles: {
        Row: Profile & { [key: string]: any };
        Insert: {
          id: string;
          organization_id?: string | null;
          email: string;
          first_name?: string | null;
          last_name?: string | null;
          avatar_url?: string | null;
          role?: RoleType;
          status?: ProfileStatus;
          created_at?: string;
          updated_at?: string;
          [key: string]: any;
        };
        Update: {
          id?: string;
          organization_id?: string | null;
          email?: string;
          first_name?: string | null;
          last_name?: string | null;
          avatar_url?: string | null;
          role?: RoleType;
          status?: ProfileStatus;
          created_at?: string;
          updated_at?: string;
          [key: string]: any;
        };
        Relationships: any[];
      };
      departments: {
        Row: Department & { [key: string]: any };
        Insert: {
          id?: string;
          organization_id: string;
          name: string;
          description?: string | null;
          department_head_id?: string | null;
          status?: DepartmentStatus;
          created_at?: string;
          updated_at?: string;
          [key: string]: any;
        };
        Update: {
          id?: string;
          organization_id?: string;
          name?: string;
          description?: string | null;
          department_head_id?: string | null;
          status?: DepartmentStatus;
          created_at?: string;
          updated_at?: string;
          [key: string]: any;
        };
        Relationships: any[];
      };
      employees: {
        Row: Employee & { [key: string]: any };
        Insert: {
          id?: string;
          organization_id: string;
          user_id?: string | null;
          employee_number?: string | null;
          first_name: string;
          last_name: string;
          email: string;
          phone?: string | null;
          address?: string | null;
          emergency_contact_name?: string | null;
          emergency_contact_phone?: string | null;
          job_title?: string | null;
          department_id?: string | null;
          manager_id?: string | null;
          employment_type?: EmploymentType;
          employment_status?: EmploymentStatus;
          start_date?: string | null;
          created_at?: string;
          updated_at?: string;
          [key: string]: any;
        };
        Update: {
          id?: string;
          organization_id?: string;
          user_id?: string | null;
          employee_number?: string | null;
          first_name?: string;
          last_name?: string;
          email?: string;
          phone?: string | null;
          address?: string | null;
          emergency_contact_name?: string | null;
          emergency_contact_phone?: string | null;
          job_title?: string | null;
          department_id?: string | null;
          manager_id?: string | null;
          employment_type?: EmploymentType;
          employment_status?: EmploymentStatus;
          start_date?: string | null;
          created_at?: string;
          updated_at?: string;
          [key: string]: any;
        };
        Relationships: any[];
      };
      roles: {
        Row: Role & { [key: string]: any };
        Insert: {
          id?: string;
          organization_id?: string | null;
          name: string;
          description?: string | null;
          is_system_role?: boolean;
          created_at?: string;
          updated_at?: string;
          [key: string]: any;
        };
        Update: {
          id?: string;
          organization_id?: string | null;
          name?: string;
          description?: string | null;
          is_system_role?: boolean;
          created_at?: string;
          updated_at?: string;
          [key: string]: any;
        };
        Relationships: any[];
      };
      permissions: {
        Row: Permission & { [key: string]: any };
        Insert: {
          id?: string;
          key: string;
          description?: string | null;
          created_at?: string;
          [key: string]: any;
        };
        Update: {
          id?: string;
          key?: string;
          description?: string | null;
          created_at?: string;
          [key: string]: any;
        };
        Relationships: any[];
      };
      role_permissions: {
        Row: RolePermission & { [key: string]: any };
        Insert: {
          role_id: string;
          permission_id: string;
          [key: string]: any;
        };
        Update: {
          role_id?: string;
          permission_id?: string;
          [key: string]: any;
        };
        Relationships: any[];
      };
      onboarding_templates: {
        Row: OnboardingTemplate & { [key: string]: any };
        Insert: {
          id?: string;
          organization_id: string;
          name: string;
          description?: string | null;
          status?: OnboardingTemplateStatus;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
          [key: string]: any;
        };
        Update: {
          id?: string;
          organization_id?: string;
          name?: string;
          description?: string | null;
          status?: OnboardingTemplateStatus;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
          [key: string]: any;
        };
        Relationships: any[];
      };
      onboarding_template_items: {
        Row: OnboardingTemplateItem & { [key: string]: any };
        Insert: {
          id?: string;
          organization_id: string;
          template_id: string;
          title: string;
          description?: string | null;
          item_type: OnboardingItemType;
          required?: boolean;
          sort_order?: number;
          created_at?: string;
          updated_at?: string;
          [key: string]: any;
        };
        Update: {
          id?: string;
          organization_id?: string;
          template_id?: string;
          title?: string;
          description?: string | null;
          item_type?: OnboardingItemType;
          required?: boolean;
          sort_order?: number;
          created_at?: string;
          updated_at?: string;
          [key: string]: any;
        };
        Relationships: any[];
      };
      onboarding_assignments: {
        Row: OnboardingAssignment & { [key: string]: any };
        Insert: {
          id?: string;
          organization_id: string;
          employee_id: string;
          template_id?: string | null;
          template_name: string;
          status?: OnboardingAssignmentStatus;
          progress_percent?: number;
          started_at?: string;
          completed_at?: string | null;
          completed_by?: string | null;
          last_reminded_at?: string | null;
          created_at?: string;
          updated_at?: string;
          [key: string]: any;
        };
        Update: {
          id?: string;
          organization_id?: string;
          employee_id?: string;
          template_id?: string | null;
          template_name?: string;
          status?: OnboardingAssignmentStatus;
          progress_percent?: number;
          started_at?: string;
          completed_at?: string | null;
          completed_by?: string | null;
          last_reminded_at?: string | null;
          created_at?: string;
          updated_at?: string;
          [key: string]: any;
        };
        Relationships: any[];
      };
      onboarding_assignment_items: {
        Row: OnboardingAssignmentItem & { [key: string]: any };
        Insert: {
          id?: string;
          organization_id: string;
          assignment_id: string;
          employee_id: string;
          title: string;
          description?: string | null;
          item_type: OnboardingItemType;
          required?: boolean;
          sort_order?: number;
          status?: OnboardingItemStatus;
          [key: string]: any;
        };
        Update: {
          id?: string;
          status?: OnboardingItemStatus;
          review_note?: string | null;
          acknowledged_at?: string | null;
          [key: string]: any;
        };
        Relationships: any[];
      };
      leave_types: {
        Row: LeaveType & { [key: string]: any };
        Insert: {
          id?: string;
          organization_id: string;
          name: string;
          annual_days: number;
          carries_over?: boolean;
          max_carry_over?: number;
          requires_approval?: boolean;
          status?: LeaveTypeStatus;
          created_at?: string;
          updated_at?: string;
          [key: string]: any;
        };
        Update: {
          name?: string;
          annual_days?: number;
          carries_over?: boolean;
          max_carry_over?: number;
          requires_approval?: boolean;
          status?: LeaveTypeStatus;
          [key: string]: any;
        };
        Relationships: any[];
      };
      leave_holidays: {
        Row: LeaveHoliday & { [key: string]: any };
        Insert: {
          id?: string;
          organization_id: string;
          holiday_date: string;
          name: string;
          created_at?: string;
          updated_at?: string;
          [key: string]: any;
        };
        Update: {
          holiday_date?: string;
          name?: string;
          [key: string]: any;
        };
        Relationships: any[];
      };
      leave_balances: {
        Row: LeaveBalance & { [key: string]: any };
        Insert: {
          id?: string;
          organization_id: string;
          employee_id: string;
          leave_type_id: string;
          year: number;
          allocated: number;
          used?: number;
          pending?: number;
          carried_over?: number;
          [key: string]: any;
        };
        Update: {
          allocated?: number;
          used?: number;
          pending?: number;
          carried_over?: number;
          [key: string]: any;
        };
        Relationships: any[];
      };
      leave_requests: {
        Row: LeaveRequest & { [key: string]: any };
        Insert: {
          id?: string;
          organization_id: string;
          employee_id: string;
          leave_type_id: string;
          start_date: string;
          end_date: string;
          duration_days: number;
          reason?: string | null;
          status?: LeaveRequestStatus;
          approver_id?: string | null;
          [key: string]: any;
        };
        Update: {
          status?: LeaveRequestStatus;
          reviewer_comment?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          [key: string]: any;
        };
        Relationships: any[];
      };
      leave_request_events: {
        Row: LeaveRequestEvent & { [key: string]: any };
        Insert: {
          id?: string;
          organization_id: string;
          request_id: string;
          actor_employee_id?: string | null;
          action: LeaveRequestEventAction;
          from_status?: string | null;
          to_status: string;
          comment?: string | null;
          created_at?: string;
          [key: string]: any;
        };
        Update: {
          comment?: string | null;
          [key: string]: any;
        };
        Relationships: any[];
      };
      onboarding_reminders: {
        Row: OnboardingReminder & { [key: string]: any };
        Insert: {
          id?: string;
          organization_id: string;
          assignment_id: string;
          employee_id: string;
          outstanding_count: number;
          created_at?: string;
          acknowledged_at?: string | null;
          [key: string]: any;
        };
        Update: {
          acknowledged_at?: string | null;
          [key: string]: any;
        };
        Relationships: any[];
      };
      hr_request_categories: {
        Row: HrRequestCategory & { [key: string]: any };
        Insert: {
          id?: string;
          organization_id: string;
          name: string;
          status?: HrRequestCategoryStatus;
          [key: string]: any;
        };
        Update: {
          name?: string;
          status?: HrRequestCategoryStatus;
          [key: string]: any;
        };
        Relationships: any[];
      };
      hr_requests: {
        Row: HrRequest & { [key: string]: any };
        Insert: {
          id?: string;
          organization_id: string;
          requester_id: string;
          category_id: string;
          subject: string;
          description: string;
          status?: HrRequestStatus;
          assigned_hr_id?: string | null;
          resolution_notes?: string | null;
          [key: string]: any;
        };
        Update: {
          status?: HrRequestStatus;
          assigned_hr_id?: string | null;
          resolution_notes?: string | null;
          [key: string]: any;
        };
        Relationships: any[];
      };
      hr_request_attachments: {
        Row: HrRequestAttachment & { [key: string]: any };
        Insert: {
          id?: string;
          organization_id: string;
          request_id: string;
          requester_id: string;
          storage_path: string;
          file_name: string;
          file_size: number;
          content_type: string;
          [key: string]: any;
        };
        Update: {
          file_name?: string;
          [key: string]: any;
        };
        Relationships: any[];
      };
      knowledge_documents: {
        Row: KnowledgeDocument & { [key: string]: any };
        Insert: {
          id?: string;
          organization_id: string;
          title: string;
          category: string;
          access_level: KnowledgeAccessLevel;
          department_id?: string | null;
          allowed_roles?: string[];
          owner_employee_id?: string | null;
          status?: KnowledgeDocumentStatus;
          current_version?: number;
          current_version_id?: string | null;
          [key: string]: any;
        };
        Update: {
          title?: string;
          category?: string;
          access_level?: KnowledgeAccessLevel;
          status?: KnowledgeDocumentStatus;
          current_version?: number;
          current_version_id?: string | null;
          [key: string]: any;
        };
        Relationships: any[];
      };
      knowledge_document_versions: {
        Row: KnowledgeDocumentVersion & { [key: string]: any };
        Insert: {
          id?: string;
          organization_id: string;
          document_id: string;
          version_number: number;
          storage_path: string;
          file_name: string;
          file_size: number;
          content_type: string;
          uploaded_by?: string | null;
          [key: string]: any;
        };
        Update: {
          file_name?: string;
          [key: string]: any;
        };
        Relationships: any[];
      };
      announcements: {
        Row: Announcement & { [key: string]: any };
        Insert: {
          id?: string;
          organization_id: string;
          title: string;
          body: string;
          audience_type: AnnouncementAudience;
          department_id?: string | null;
          allowed_roles?: string[];
          status?: AnnouncementStatus;
          priority?: AnnouncementPriority;
          publish_at?: string | null;
          published_at?: string | null;
          expires_at?: string | null;
          created_by?: string | null;
          [key: string]: any;
        };
        Update: {
          title?: string;
          body?: string;
          status?: AnnouncementStatus;
          [key: string]: any;
        };
        Relationships: any[];
      };
      notifications: {
        Row: Notification & { [key: string]: any };
        Insert: {
          id?: string;
          organization_id: string;
          recipient_profile_id: string;
          type: NotificationType;
          title: string;
          body: string;
          href?: string | null;
          priority?: AnnouncementPriority;
          read_at?: string | null;
          email_status?: NotificationEmailStatus;
          [key: string]: any;
        };
        Update: {
          read_at?: string | null;
          email_status?: NotificationEmailStatus;
          [key: string]: any;
        };
        Relationships: any[];
      };
      notification_preferences: {
        Row: NotificationPreference & { [key: string]: any };
        Insert: {
          profile_id: string;
          organization_id: string;
          in_app?: boolean;
          email?: boolean;
          [key: string]: any;
        };
        Update: {
          in_app?: boolean;
          email?: boolean;
          [key: string]: any;
        };
        Relationships: any[];
      };
      knowledge_chunks: {
        Row: KnowledgeChunk & { [key: string]: any };
        Insert: {
          organization_id: string;
          document_id: string;
          version_id: string;
          chunk_index: number;
          content_text: string;
          [key: string]: any;
        };
        Update: {
          content_text?: string;
          [key: string]: any;
        };
        Relationships: any[];
      };
      ai_chat_sessions: {
        Row: AiChatSession & { [key: string]: any };
        Insert: {
          organization_id: string;
          profile_id: string;
          [key: string]: any;
        };
        Update: {
          title?: string;
          [key: string]: any;
        };
        Relationships: any[];
      };
      ai_chat_messages: {
        Row: AiChatMessage & { [key: string]: any };
        Insert: {
          organization_id: string;
          session_id: string;
          profile_id: string;
          role: "user" | "assistant";
          content: string;
          [key: string]: any;
        };
        Update: {
          content?: string;
          [key: string]: any;
        };
        Relationships: any[];
      };
      ai_pending_actions: {
        Row: AiPendingAction & { [key: string]: any };
        Insert: {
          organization_id: string;
          profile_id: string;
          session_id: string;
          action_type: "leave_request" | "announcement_publish";
          [key: string]: any;
        };
        Update: {
          status?: "pending" | "confirmed" | "cancelled";
          [key: string]: any;
        };
        Relationships: any[];
      };
      audit_logs: {
        Row: AuditLog & { [key: string]: any };
        Insert: {
          id?: string;
          organization_id: string;
          actor_id?: string | null;
          action: string;
          resource_target: string;
          metadata_json?: Json;
          [key: string]: any;
        };
        Update: {
          action?: string;
          [key: string]: any;
        };
        Relationships: any[];
      };
      hr_request_events: {
        Row: HrRequestEvent & { [key: string]: any };
        Insert: {
          id?: string;
          organization_id: string;
          request_id: string;
          actor_employee_id?: string | null;
          action: HrRequestEventAction;
          from_status?: string | null;
          to_status?: string | null;
          comment?: string | null;
          [key: string]: any;
        };
        Update: {
          comment?: string | null;
          [key: string]: any;
        };
        Relationships: any[];
      };
      profile_roles: {
        Row: ProfileRole & { [key: string]: any };
        Insert: {
          profile_id: string;
          role_id: string;
          [key: string]: any;
        };
        Update: {
          profile_id?: string;
          role_id?: string;
          [key: string]: any;
        };
        Relationships: any[];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      auth_employee_access_blocked: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      lookup_auth_user_by_email: {
        Args: { p_email: string };
        Returns: {
          id: string;
          email: string;
          email_confirmed_at: string | null;
        }[];
      };
      provision_employee_invitation: {
        Args: {
          p_organization_id: string;
          p_employee_id: string;
          p_auth_user_id: string;
        };
        Returns: undefined;
      };
      activate_invited_profile: {
        Args: Record<PropertyKey, never>;
        Returns: undefined;
      };
      initiate_employee_onboarding: {
        Args: { p_employee_id: string; p_template_id: string };
        Returns: string;
      };
      complete_onboarding_task: {
        Args: { p_item_id: string };
        Returns: undefined;
      };
      submit_onboarding_document: {
        Args: {
          p_item_id: string;
          p_storage_path: string;
          p_file_name: string;
          p_file_size: number;
          p_content_type: string;
        };
        Returns: undefined;
      };
      review_onboarding_item: {
        Args: { p_item_id: string; p_decision: string; p_note: string | null };
        Returns: undefined;
      };
      complete_employee_onboarding: {
        Args: { p_assignment_id: string };
        Returns: undefined;
      };
      record_due_onboarding_reminders: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      ensure_leave_balances: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      save_leave_type: {
        Args: {
          p_leave_type_id: string | null;
          p_name: string;
          p_annual_days: number;
          p_carries_over: boolean;
          p_max_carry_over: number;
          p_requires_approval: boolean;
        };
        Returns: string;
      };
      archive_leave_type: {
        Args: { p_leave_type_id: string };
        Returns: undefined;
      };
      save_leave_holiday: {
        Args: { p_holiday_id: string | null; p_holiday_date: string; p_name: string };
        Returns: string;
      };
      delete_leave_holiday: {
        Args: { p_holiday_id: string };
        Returns: undefined;
      };
      submit_leave_request: {
        Args: {
          p_leave_type_id: string;
          p_start_date: string;
          p_end_date: string;
          p_reason: string | null;
        };
        Returns: string;
      };
      cancel_leave_request: {
        Args: { p_request_id: string };
        Returns: undefined;
      };
      review_leave_request: {
        Args: { p_request_id: string; p_decision: string; p_comment: string | null };
        Returns: undefined;
      };
      leave_duration_days: {
        Args: { p_organization_id: string; p_start: string; p_end: string };
        Returns: number;
      };
      ensure_hr_request_categories: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      save_hr_request_category: {
        Args: { p_category_id: string | null; p_name: string };
        Returns: string;
      };
      archive_hr_request_category: {
        Args: { p_category_id: string };
        Returns: undefined;
      };
      submit_hr_request: {
        Args: { p_category_id: string; p_subject: string; p_description: string };
        Returns: string;
      };
      add_hr_request_attachment: {
        Args: {
          p_request_id: string;
          p_storage_path: string;
          p_file_name: string;
          p_file_size: number;
          p_content_type: string;
        };
        Returns: string;
      };
      assign_hr_request: {
        Args: { p_request_id: string; p_assignee_id: string };
        Returns: undefined;
      };
      update_hr_request_status: {
        Args: { p_request_id: string; p_status: string; p_resolution_notes: string | null };
        Returns: undefined;
      };
      create_knowledge_document: {
        Args: {
          p_title: string;
          p_category: string;
          p_access_level: string;
          p_department_id: string | null;
          p_allowed_roles: string[];
        };
        Returns: string;
      };
      add_knowledge_document_version: {
        Args: {
          p_document_id: string;
          p_storage_path: string;
          p_file_name: string;
          p_file_size: number;
          p_content_type: string;
        };
        Returns: string;
      };
      update_knowledge_document_access: {
        Args: {
          p_document_id: string;
          p_title: string;
          p_category: string;
          p_access_level: string;
          p_department_id: string | null;
          p_allowed_roles: string[];
        };
        Returns: undefined;
      };
      archive_knowledge_document: {
        Args: { p_document_id: string };
        Returns: undefined;
      };
      save_announcement: {
        Args: {
          p_announcement_id: string | null;
          p_title: string;
          p_body: string;
          p_audience_type: string;
          p_department_id: string | null;
          p_allowed_roles: string[];
          p_priority: string;
          p_expires_at: string | null;
        };
        Returns: string;
      };
      publish_announcement: {
        Args: { p_announcement_id: string; p_publish_at: string | null };
        Returns: string;
      };
      archive_announcement: {
        Args: { p_announcement_id: string };
        Returns: undefined;
      };
      publish_due_announcements: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      mark_notification_read: {
        Args: { p_notification_id: string };
        Returns: undefined;
      };
      mark_all_notifications_read: {
        Args: Record<PropertyKey, never>;
        Returns: undefined;
      };
      save_notification_preferences: {
        Args: { p_in_app: boolean; p_email: boolean };
        Returns: undefined;
      };
      load_analytics_snapshot: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      replace_knowledge_chunks: {
        Args: { p_document_id: string; p_chunks: Json };
        Returns: number;
      };
      match_knowledge_chunks: {
        Args: { p_query: string; p_embedding?: number[] | null; p_match_count?: number };
        Returns: Json;
      };
      ensure_ai_chat_session: {
        Args: { p_session_id?: string | null };
        Returns: string;
      };
      append_ai_chat_message: {
        Args: { p_session_id: string; p_role: string; p_content: string; p_citations?: Json };
        Returns: string;
      };
      create_ai_pending_action: {
        Args: { p_session_id: string; p_action_type: string; p_payload: Json };
        Returns: string;
      };
      resolve_ai_pending_action: {
        Args: { p_action_id: string; p_decision: string };
        Returns: Json;
      };
      log_ai_interaction: {
        Args: { p_session_id: string; p_intent: string; p_metadata?: Json };
        Returns: string;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};
