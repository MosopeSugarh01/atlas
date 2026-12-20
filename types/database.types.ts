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
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};
