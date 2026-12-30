export type ProjectStatus = "In Progress" | "Completed" | "Delayed" | "Planned";

export type SiteRole =
  "owner_admin" | "project_manager" | "site_supervisor" | "worker" | "finance";
export type ProjectSummary = {
  my_role: SiteRole;
  last_report: string | null;
  report_count: number | null;
};
export type SupabaseProject = ProjectRow & ProjectSummary;
export type ProjectRow = {
  archived_at?: string | null;
  is_demo: boolean;
  require_report_location: boolean;
  id: string;
  name: string;
  location: string | null;
  description: string | null;
  status: ProjectStatus;
  progress: number;
  budget: number | null;
  expenses: number | null;
  created_at: string;
  pronari_id: string;
  organization_id: string;
};

export type DailyReport = {
  id: string;
  project_id: string;
  author_id: string;
  report_date: string;
  work_description: string;
  progress_percent: number | null;
  issues: string | null;
  photo_paths: string[];
  created_at: string;
};

export type ProjectExpenseCategory =
  "materials" | "labor" | "transport" | "equipment" | "other";

export type ProjectExpenseStatus = "submitted" | "approved" | "rejected";

export type ProjectExpense = {
  id: string;
  project_id: string;
  expense_date: string;
  amount: number;
  category: ProjectExpenseCategory;
  payee: string;
  description: string;
  receipt_path: string | null;
  is_unplanned: boolean;
  status: ProjectExpenseStatus;
  created_by: string;
  created_at: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_note: string | null;
};

export type Database = {
  public: {
    Tables: {
      report_locations: {
        Row: {
          report_id: string;
          latitude: number;
          longitude: number;
          accuracy_m: number | null;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      organization_invitations: {
        Row: {
          id: string;
          employee_name: string | null;
          organization_id: string;
          project_id: string | null;
          email: string | null;
          organization_role: "owner_admin" | "member" | null;
          project_role: Exclude<SiteRole, "owner_admin"> | null;
          expires_at: string;
          accepted_at: string | null;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      projects: {
        Row: ProjectRow;
        Insert: {
          id?: string;
          name: string;
          location?: string | null;
          description?: string | null;
          status?: ProjectStatus;
          progress?: number;
          budget?: number;
          expenses?: number;
          created_at?: string;
          pronari_id?: never;
          organization_id?: never;
        };
        Update: {
          id?: string;
          name?: string;
          location?: string | null;
          description?: string | null;
          status?: ProjectStatus;
          progress?: number;
          budget?: number;
          expenses?: number;
          created_at?: string;
          pronari_id?: never;
          organization_id?: never;
        };
        Relationships: [];
      };
      daily_reports: {
        Row: DailyReport;
        Insert: {
          id?: string;
          project_id: string;
          author_id?: never;
          report_date?: string;
          work_description: string;
          progress_percent?: number | null;
          expenses?: number;
          issues?: string | null;
          photo_paths?: string[];
          created_at?: string;
        };
        Update: {
          id?: string;
          project_id?: string;
          author_id?: never;
          report_date?: string;
          work_description?: string;
          progress_percent?: number | null;
          expenses?: number;
          issues?: string | null;
          photo_paths?: string[];
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "daily_reports_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          user_id: string;
          email: string;
          display_name: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          email: string;
          display_name: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          email?: string;
          display_name?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      project_expenses: {
        Row: ProjectExpense;
        Insert: {
          id?: string;
          project_id: string;
          expense_date?: string;
          amount: number;
          category: ProjectExpenseCategory;
          payee: string;
          description: string;
          receipt_path?: string | null;
          is_unplanned?: boolean;
          status?: ProjectExpenseStatus;
          created_by?: string;
          created_at?: string;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          review_note?: string | null;
        };
        Update: {
          expense_date?: string;
          amount?: number;
          category?: ProjectExpenseCategory;
          payee?: string;
          description?: string;
          receipt_path?: string | null;
          is_unplanned?: boolean;
          status?: ProjectExpenseStatus;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          review_note?: string | null;
        };
        Relationships: [];
      };
      project_expense_events: {
        Row: {
          id: string;
          expense_id: string;
          actor_id: string;
          action: string;
          note: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          expense_id: string;
          actor_id: string;
          action: string;
          note?: string | null;
          created_at?: string;
        };
        Update: never;
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      archive_project: {
        Args: { p_project: string; p_archive: boolean };
        Returns: undefined;
      };
      transfer_founder: {
        Args: { p_org: string; p_successor: string };
        Returns: undefined;
      };
      set_push_device: {
        Args: { p_token: string; p_enabled: boolean };
        Returns: undefined;
      };
      can_close_account: { Args: Record<never, never>; Returns: boolean };
      submit_report_draft: {
        Args: Database["public"]["Functions"]["create_daily_report"]["Args"] & {
          p_draft: string;
        };
        Returns: boolean;
      };
      project_contributors: {
        Args: { p_project: string; p_users: string[] };
        Returns: { user_id: string; display_name: string }[];
      };
      create_employee_code: {
        Args: Database["public"]["Functions"]["register_employee"]["Args"];
        Returns: string;
      };
      register_employee: {
        Args: {
          p_org: string;
          p_project: string | null;
          p_name: string;
          p_email: string | null;
          p_role: string | null;
        };
        Returns: string;
      };
      rename_company: {
        Args: { p_org: string; p_name: string };
        Returns: undefined;
      };
      is_company_founder: { Args: { p_org: string }; Returns: boolean };
      manage_company_member: {
        Args: {
          p_org: string;
          p_user: string;
          p_action: string;
          p_project: string | null;
        };
        Returns: undefined;
      };
      revoke_invitation: { Args: { p_id: string }; Returns: undefined };
      set_report_location_required: {
        Args: { p_project: string; p_required: boolean };
        Returns: undefined;
      };
      project_summary: {
        Args: { p_ids: string[] };
        Returns: (ProjectSummary & { project_id: string })[];
      };
      add_project: {
        Args: {
          p_org: string;
          p_name: string;
          p_location: string | null;
          p_description: string | null;
          p_status: ProjectStatus;
          p_progress: number;
          p_budget: number;
          p_require_location: boolean;
        };
        Returns: string;
      };
      create_daily_report: {
        Args: {
          p_project_id: string;
          p_report_date: string;
          p_work_description: string;
          p_progress_percent: number | null;
          p_lat: number | null;
          p_lng: number | null;
          p_accuracy: number | null;
          p_issues: string | null;
          p_photo_paths: string[];
        };
        Returns: string;
      };
      get_project_financials: {
        Args: { p_project_ids: string[] };
        Returns: {
          project_id: string;
          budget: number;
          expenses: number;
        }[];
      };
      create_organization: {
        Args: { p_name: string };
        Returns: string;
      };
      get_my_organizations: {
        Args: Record<PropertyKey, never>;
        Returns: {
          organization_id: string;
          organization_name: string;
          organization_role: "owner_admin" | "member";
          is_default: boolean;
        }[];
      };
      set_default_organization: {
        Args: { p_organization_id: string };
        Returns: undefined;
      };
      get_organization_members: {
        Args: {
          p_organization_id: string;
          p_project_id?: string | null;
        };
        Returns: {
          user_id: string;
          display_name: string;
          email: string | null;
          organization_role: "owner_admin" | "member";
          project_role:
            "project_manager" | "site_supervisor" | "worker" | "finance" | null;
          project_member_active: boolean | null;
        }[];
      };
      assign_project_member: {
        Args: {
          p_project_id: string;
          p_user_id: string;
          p_role: string;
        };
        Returns: undefined;
      };
      create_company_invitation: {
        Args: {
          p_organization_id: string;
          p_project_id: string | null;
          p_email: string | null;
          p_organization_role: string | null;
          p_project_role: string | null;
          p_invitation_type: string;
        };
        Returns: string;
      };
      accept_company_invitation: {
        Args: { p_code: string };
        Returns: string | null;
      };
      cancel_company_invitation: {
        Args: { p_code: string };
        Returns: undefined;
      };
      create_project_expense: {
        Args: {
          p_project_id: string;
          p_expense_date: string;
          p_amount: number;
          p_category: ProjectExpenseCategory;
          p_payee: string;
          p_description: string;
          p_is_unplanned: boolean;
          p_receipt_path: string | null;
        };
        Returns: string;
      };
      review_project_expense: {
        Args: {
          p_expense_id: string;
          p_status: "approved" | "rejected";
          p_note?: string | null;
        };
        Returns: undefined;
      };
      get_project_expense_permissions: {
        Args: { p_project_id: string };
        Returns: {
          can_create: boolean;
          can_review: boolean;
          can_view_all: boolean;
        }[];
      };
      get_project_management_permission: {
        Args: { p_project_id: string };
        Returns: boolean;
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
