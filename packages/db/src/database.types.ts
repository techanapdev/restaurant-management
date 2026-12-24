export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      ai_apps: {
        Row: {
          branch_id: string | null
          client_id: string
          client_name: string
          created_at: string
          id: string
          last_used_at: string | null
          revoked_at: string | null
          scopes: string[]
          tenant_id: string
          user_id: string
        }
        Insert: {
          branch_id?: string | null
          client_id: string
          client_name: string
          created_at?: string
          id?: string
          last_used_at?: string | null
          revoked_at?: string | null
          scopes: string[]
          tenant_id: string
          user_id: string
        }
        Update: {
          branch_id?: string | null
          client_id?: string
          client_name?: string
          created_at?: string
          id?: string
          last_used_at?: string | null
          revoked_at?: string | null
          scopes?: string[]
          tenant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_apps_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "ai_apps_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_changes: {
        Row: {
          app_id: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          expires_at: string
          id: string
          kind: string
          needs_owner: boolean
          result: Json | null
          rows: Json
          status: string
          tenant_id: string
          undone_at: string | null
        }
        Insert: {
          app_id: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          expires_at: string
          id?: string
          kind: string
          needs_owner: boolean
          result?: Json | null
          rows: Json
          status?: string
          tenant_id: string
          undone_at?: string | null
        }
        Update: {
          app_id?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          expires_at?: string
          id?: string
          kind?: string
          needs_owner?: boolean
          result?: Json | null
          rows?: Json
          status?: string
          tenant_id?: string
          undone_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_changes_app_id_fkey"
            columns: ["app_id"]
            isOneToOne: false
            referencedRelation: "ai_apps"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_changes_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_codes: {
        Row: {
          app_id: string
          challenge: string
          code_hash: string
          expires_at: string
          redirect_uri: string
          used_at: string | null
        }
        Insert: {
          app_id: string
          challenge: string
          code_hash: string
          expires_at?: string
          redirect_uri: string
          used_at?: string | null
        }
        Update: {
          app_id?: string
          challenge?: string
          code_hash?: string
          expires_at?: string
          redirect_uri?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_codes_app_id_fkey"
            columns: ["app_id"]
            isOneToOne: false
            referencedRelation: "ai_apps"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_tokens: {
        Row: {
          app_id: string
          expires_at: string
          kind: string
          replaced_at: string | null
          token_hash: string
        }
        Insert: {
          app_id: string
          expires_at: string
          kind: string
          replaced_at?: string | null
          token_hash: string
        }
        Update: {
          app_id?: string
          expires_at?: string
          kind?: string
          replaced_at?: string | null
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_tokens_app_id_fkey"
            columns: ["app_id"]
            isOneToOne: false
            referencedRelation: "ai_apps"
            referencedColumns: ["id"]
          },
        ]
      }
      api_keys: {
        Row: {
          branch_id: string | null
          created_at: string
          created_by: string | null
          id: string
          last_used_at: string | null
          name: string
          revoked_at: string | null
          tail: string
          tenant_id: string
          token_hash: string
        }
        Insert: {
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          last_used_at?: string | null
          name: string
          revoked_at?: string | null
          tail: string
          tenant_id: string
          token_hash: string
        }
        Update: {
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          last_used_at?: string | null
          name?: string
          revoked_at?: string | null
          tail?: string
          tenant_id?: string
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "api_keys_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "api_keys_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_log: {
        Row: {
          action: string
          actor_user_id: string | null
          at: string
          channel: string | null
          event: string | null
          id: number
          new_data: Json | null
          old_data: Json | null
          row_id: string | null
          table_name: string
          tenant_id: string | null
          via_grant_id: string | null
        }
        Insert: {
          action: string
          actor_user_id?: string | null
          at?: string
          channel?: string | null
          event?: string | null
          id?: never
          new_data?: Json | null
          old_data?: Json | null
          row_id?: string | null
          table_name: string
          tenant_id?: string | null
          via_grant_id?: string | null
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          at?: string
          channel?: string | null
          event?: string | null
          id?: never
          new_data?: Json | null
          old_data?: Json | null
          row_id?: string | null
          table_name?: string
          tenant_id?: string | null
          via_grant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_log_via_grant_id_fkey"
            columns: ["via_grant_id"]
            isOneToOne: false
            referencedRelation: "support_grants"
            referencedColumns: ["id"]
          },
        ]
      }
      bill_feedback: {
        Row: {
          answered_at: string | null
          bill_id: string
          branch_id: string
          comment: string | null
          created_at: string
          score: number | null
          tenant_id: string
          token: string
        }
        Insert: {
          answered_at?: string | null
          bill_id: string
          branch_id: string
          comment?: string | null
          created_at?: string
          score?: number | null
          tenant_id: string
          token?: string
        }
        Update: {
          answered_at?: string | null
          bill_id?: string
          branch_id?: string
          comment?: string | null
          created_at?: string
          score?: number | null
          tenant_id?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "bill_feedback_bill_id_tenant_id_fkey"
            columns: ["bill_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "bills"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "bill_feedback_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      bill_lines: {
        Row: {
          amount: number
          bill_id: string
          description: string
          id: string
          kind: string
          order_item_id: string | null
          qty: number
          tenant_id: string
          unit_price: number
        }
        Insert: {
          amount: number
          bill_id: string
          description: string
          id?: string
          kind?: string
          order_item_id?: string | null
          qty: number
          tenant_id: string
          unit_price: number
        }
        Update: {
          amount?: number
          bill_id?: string
          description?: string
          id?: string
          kind?: string
          order_item_id?: string | null
          qty?: number
          tenant_id?: string
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "bill_lines_bill_id_tenant_id_fkey"
            columns: ["bill_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "bills"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "bill_lines_order_item_id_tenant_id_fkey"
            columns: ["order_item_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "order_items"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      bills: {
        Row: {
          branch_id: string
          closed_at: string | null
          closed_by: string | null
          customer_id: string | null
          discount: number
          discount_by: string | null
          discount_preset_id: string | null
          discount_reason: string | null
          id: string
          opened_at: string
          opened_by: string | null
          points_discount: number
          points_earned: number
          points_redeemed: number
          promotion_code_id: string | null
          promotion_discount: number
          promotion_id: string | null
          referrer_id: string | null
          refund_method: Database["public"]["Enums"]["payment_method"] | null
          service_charge: number
          session_id: string | null
          status: Database["public"]["Enums"]["bill_status"]
          subtotal: number
          tax_invoice: Json | null
          tenant_id: string
          total: number
          vat: number
          vat_mode: string | null
          vat_rate: number | null
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          branch_id: string
          closed_at?: string | null
          closed_by?: string | null
          customer_id?: string | null
          discount?: number
          discount_by?: string | null
          discount_preset_id?: string | null
          discount_reason?: string | null
          id: string
          opened_at?: string
          opened_by?: string | null
          points_discount?: number
          points_earned?: number
          points_redeemed?: number
          promotion_code_id?: string | null
          promotion_discount?: number
          promotion_id?: string | null
          referrer_id?: string | null
          refund_method?: Database["public"]["Enums"]["payment_method"] | null
          service_charge?: number
          session_id?: string | null
          status?: Database["public"]["Enums"]["bill_status"]
          subtotal?: number
          tax_invoice?: Json | null
          tenant_id: string
          total?: number
          vat?: number
          vat_mode?: string | null
          vat_rate?: number | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          branch_id?: string
          closed_at?: string | null
          closed_by?: string | null
          customer_id?: string | null
          discount?: number
          discount_by?: string | null
          discount_preset_id?: string | null
          discount_reason?: string | null
          id?: string
          opened_at?: string
          opened_by?: string | null
          points_discount?: number
          points_earned?: number
          points_redeemed?: number
          promotion_code_id?: string | null
          promotion_discount?: number
          promotion_id?: string | null
          referrer_id?: string | null
          refund_method?: Database["public"]["Enums"]["payment_method"] | null
          service_charge?: number
          session_id?: string | null
          status?: Database["public"]["Enums"]["bill_status"]
          subtotal?: number
          tax_invoice?: Json | null
          tenant_id?: string
          total?: number
          vat?: number
          vat_mode?: string | null
          vat_rate?: number | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bills_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "bills_customer_id_tenant_id_fkey"
            columns: ["customer_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "bills_discount_preset_id_fkey"
            columns: ["discount_preset_id"]
            isOneToOne: false
            referencedRelation: "discount_presets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bills_promotion_code_id_fkey"
            columns: ["promotion_code_id"]
            isOneToOne: false
            referencedRelation: "promotion_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bills_promotion_id_tenant_id_fkey"
            columns: ["promotion_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "promotions"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "bills_referrer_id_tenant_id_fkey"
            columns: ["referrer_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "bills_session_id_tenant_id_fkey"
            columns: ["session_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "table_sessions"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      branch_screens: {
        Row: {
          branch_id: string
          device_id: string
          last_seen_at: string
          screen: string
          tenant_id: string
        }
        Insert: {
          branch_id: string
          device_id: string
          last_seen_at?: string
          screen: string
          tenant_id: string
        }
        Update: {
          branch_id?: string
          device_id?: string
          last_seen_at?: string
          screen?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "branch_screens_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      branch_stock: {
        Row: {
          branch_id: string
          ingredient_id: string
          low_at: number | null
          on_hand: number
          tenant_id: string
        }
        Insert: {
          branch_id: string
          ingredient_id: string
          low_at?: number | null
          on_hand?: number
          tenant_id: string
        }
        Update: {
          branch_id?: string
          ingredient_id?: string
          low_at?: number | null
          on_hand?: number
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "branch_stock_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "branch_stock_ingredient_id_tenant_id_fkey"
            columns: ["ingredient_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "ingredients"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      branches: {
        Row: {
          active: boolean
          address: string | null
          code: string
          created_at: string
          id: string
          name: string
          receipt_backup_station_id: string | null
          receipt_printer: Json | null
          settings: Json
          tenant_id: string
          theme: Json
          timezone: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          address?: string | null
          code: string
          created_at?: string
          id?: string
          name: string
          receipt_backup_station_id?: string | null
          receipt_printer?: Json | null
          settings?: Json
          tenant_id: string
          theme?: Json
          timezone?: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          address?: string | null
          code?: string
          created_at?: string
          id?: string
          name?: string
          receipt_backup_station_id?: string | null
          receipt_printer?: Json | null
          settings?: Json
          tenant_id?: string
          theme?: Json
          timezone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "branches_receipt_backup_fkey"
            columns: ["receipt_backup_station_id", "id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "kitchen_stations"
            referencedColumns: ["id", "branch_id", "tenant_id"]
          },
          {
            foreignKeyName: "branches_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      buffet_package_branch_prices: {
        Row: {
          branch_id: string
          package_id: string
          price_adult: number | null
          price_child: number | null
          tenant_id: string
          updated_at: string
          updated_by: string | null
          weekend_price_adult: number | null
          weekend_price_child: number | null
        }
        Insert: {
          branch_id: string
          package_id: string
          price_adult?: number | null
          price_child?: number | null
          tenant_id: string
          updated_at?: string
          updated_by?: string | null
          weekend_price_adult?: number | null
          weekend_price_child?: number | null
        }
        Update: {
          branch_id?: string
          package_id?: string
          price_adult?: number | null
          price_child?: number | null
          tenant_id?: string
          updated_at?: string
          updated_by?: string | null
          weekend_price_adult?: number | null
          weekend_price_child?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "buffet_package_branch_prices_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "buffet_package_branch_prices_package_id_tenant_id_fkey"
            columns: ["package_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "buffet_packages"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      buffet_package_items: {
        Row: {
          menu_item_id: string
          package_id: string
          tenant_id: string
        }
        Insert: {
          menu_item_id: string
          package_id: string
          tenant_id: string
        }
        Update: {
          menu_item_id?: string
          package_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "buffet_package_items_menu_item_id_tenant_id_fkey"
            columns: ["menu_item_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branch_menu"
            referencedColumns: ["menu_item_id", "tenant_id"]
          },
          {
            foreignKeyName: "buffet_package_items_menu_item_id_tenant_id_fkey"
            columns: ["menu_item_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "buffet_package_items_package_id_tenant_id_fkey"
            columns: ["package_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "buffet_packages"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      buffet_packages: {
        Row: {
          active: boolean
          created_at: string
          duration_minutes: number | null
          id: string
          name: string
          price_adult: number
          price_child: number | null
          rules: Json
          tenant_id: string
          weekend_price_adult: number | null
          weekend_price_child: number | null
        }
        Insert: {
          active?: boolean
          created_at?: string
          duration_minutes?: number | null
          id?: string
          name: string
          price_adult: number
          price_child?: number | null
          rules?: Json
          tenant_id: string
          weekend_price_adult?: number | null
          weekend_price_child?: number | null
        }
        Update: {
          active?: boolean
          created_at?: string
          duration_minutes?: number | null
          id?: string
          name?: string
          price_adult?: number
          price_child?: number | null
          rules?: Json
          tenant_id?: string
          weekend_price_adult?: number | null
          weekend_price_child?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "buffet_packages_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_drawer_sessions: {
        Row: {
          branch_id: string
          closed_at: string | null
          closed_by: string | null
          counted_cash: number | null
          day_close_id: string | null
          denominations: Json | null
          difference: number | null
          expected_cash: number | null
          id: string
          note: string | null
          opened_at: string
          opened_by: string
          opening_float: number
          tenant_id: string
        }
        Insert: {
          branch_id: string
          closed_at?: string | null
          closed_by?: string | null
          counted_cash?: number | null
          day_close_id?: string | null
          denominations?: Json | null
          difference?: number | null
          expected_cash?: number | null
          id?: string
          note?: string | null
          opened_at?: string
          opened_by: string
          opening_float: number
          tenant_id: string
        }
        Update: {
          branch_id?: string
          closed_at?: string | null
          closed_by?: string | null
          counted_cash?: number | null
          day_close_id?: string | null
          denominations?: Json | null
          difference?: number | null
          expected_cash?: number | null
          id?: string
          note?: string | null
          opened_at?: string
          opened_by?: string
          opening_float?: number
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_drawer_sessions_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "cash_drawer_sessions_day_close_id_tenant_id_fkey"
            columns: ["day_close_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "day_closes"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      cash_movements: {
        Row: {
          amount: number
          branch_id: string
          created_at: string
          created_by: string
          drawer_id: string
          id: string
          kind: string
          reason: string
          tenant_id: string
        }
        Insert: {
          amount: number
          branch_id: string
          created_at?: string
          created_by: string
          drawer_id: string
          id: string
          kind: string
          reason: string
          tenant_id: string
        }
        Update: {
          amount?: number
          branch_id?: string
          created_at?: string
          created_by?: string
          drawer_id?: string
          id?: string
          kind?: string
          reason?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_movements_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "cash_movements_drawer_id_tenant_id_fkey"
            columns: ["drawer_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "cash_drawer_sessions"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      contact_channels: {
        Row: {
          email: string | null
          id: string
          line_url: string | null
          partner_id: string | null
          phone: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          email?: string | null
          id?: string
          line_url?: string | null
          partner_id?: string | null
          phone?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          email?: string | null
          id?: string
          line_url?: string | null
          partner_id?: string | null
          phone?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contact_channels_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: true
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
        ]
      }
      credit_note_counters: {
        Row: {
          branch_id: string
          last: number
          period: string
          tenant_id: string
        }
        Insert: {
          branch_id: string
          last?: number
          period: string
          tenant_id: string
        }
        Update: {
          branch_id?: string
          last?: number
          period?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "credit_note_counters_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      credit_notes: {
        Row: {
          bill_id: string
          branch_id: string
          buyer: Json
          cash_movement_id: string | null
          correct_value: number
          credited_before: number
          difference: number
          id: string
          invoice_date: string
          invoice_id: string
          invoice_number: string
          issued_at: string
          issued_by: string
          number: string
          original_value: number
          reason: string
          refund_method: Database["public"]["Enums"]["payment_method"]
          seller: Json
          tenant_id: string
          total: number
          vat: number
          vat_rate: number
        }
        Insert: {
          bill_id: string
          branch_id: string
          buyer: Json
          cash_movement_id?: string | null
          correct_value: number
          credited_before: number
          difference: number
          id: string
          invoice_date: string
          invoice_id: string
          invoice_number: string
          issued_at?: string
          issued_by: string
          number: string
          original_value: number
          reason: string
          refund_method: Database["public"]["Enums"]["payment_method"]
          seller: Json
          tenant_id: string
          total: number
          vat: number
          vat_rate: number
        }
        Update: {
          bill_id?: string
          branch_id?: string
          buyer?: Json
          cash_movement_id?: string | null
          correct_value?: number
          credited_before?: number
          difference?: number
          id?: string
          invoice_date?: string
          invoice_id?: string
          invoice_number?: string
          issued_at?: string
          issued_by?: string
          number?: string
          original_value?: number
          reason?: string
          refund_method?: Database["public"]["Enums"]["payment_method"]
          seller?: Json
          tenant_id?: string
          total?: number
          vat?: number
          vat_rate?: number
        }
        Relationships: [
          {
            foreignKeyName: "credit_notes_bill_id_tenant_id_fkey"
            columns: ["bill_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "bills"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "credit_notes_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "credit_notes_cash_movement_id_fkey"
            columns: ["cash_movement_id"]
            isOneToOne: false
            referencedRelation: "cash_movements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "credit_notes_invoice_id_tenant_id_fkey"
            columns: ["invoice_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "tax_invoices"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      customer_profiles: {
        Row: {
          birthday: string | null
          customer_id: string
          email: string | null
          gender: string | null
          tenant_id: string
          updated_at: string
        }
        Insert: {
          birthday?: string | null
          customer_id: string
          email?: string | null
          gender?: string | null
          tenant_id: string
          updated_at?: string
        }
        Update: {
          birthday?: string | null
          customer_id?: string
          email?: string | null
          gender?: string | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_profiles_customer_id_tenant_id_fkey"
            columns: ["customer_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      customers: {
        Row: {
          display_name: string | null
          first_seen_at: string
          id: string
          imported_from: string | null
          last_seen_at: string
          line_user_id: string | null
          marketing_consent_at: string | null
          phone: string | null
          picture_url: string | null
          points: number
          privacy_consented_at: string | null
          privacy_notice_version: string | null
          referral_code: string | null
          tenant_id: string
        }
        Insert: {
          display_name?: string | null
          first_seen_at?: string
          id?: string
          imported_from?: string | null
          last_seen_at?: string
          line_user_id?: string | null
          marketing_consent_at?: string | null
          phone?: string | null
          picture_url?: string | null
          points?: number
          privacy_consented_at?: string | null
          privacy_notice_version?: string | null
          referral_code?: string | null
          tenant_id: string
        }
        Update: {
          display_name?: string | null
          first_seen_at?: string
          id?: string
          imported_from?: string | null
          last_seen_at?: string
          line_user_id?: string | null
          marketing_consent_at?: string | null
          phone?: string | null
          picture_url?: string | null
          points?: number
          privacy_consented_at?: string | null
          privacy_notice_version?: string | null
          referral_code?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "customers_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      day_closes: {
        Row: {
          bills_count: number
          branch_id: string
          business_date: string
          cash_counted: number | null
          cash_difference: number | null
          cash_expected: number | null
          closed_at: string
          closed_by: string
          credit_notes_count: number
          credit_notes_total: number
          discounts_total: number
          id: string
          note: string | null
          payments_total: number
          period_end: string
          period_start: string
          tenant_id: string
          totals_by_method: Json
          voids_count: number
          voids_total: number
        }
        Insert: {
          bills_count: number
          branch_id: string
          business_date: string
          cash_counted?: number | null
          cash_difference?: number | null
          cash_expected?: number | null
          closed_at?: string
          closed_by: string
          credit_notes_count?: number
          credit_notes_total?: number
          discounts_total: number
          id?: string
          note?: string | null
          payments_total: number
          period_end: string
          period_start: string
          tenant_id: string
          totals_by_method: Json
          voids_count: number
          voids_total: number
        }
        Update: {
          bills_count?: number
          branch_id?: string
          business_date?: string
          cash_counted?: number | null
          cash_difference?: number | null
          cash_expected?: number | null
          closed_at?: string
          closed_by?: string
          credit_notes_count?: number
          credit_notes_total?: number
          discounts_total?: number
          id?: string
          note?: string | null
          payments_total?: number
          period_end?: string
          period_start?: string
          tenant_id?: string
          totals_by_method?: Json
          voids_count?: number
          voids_total?: number
        }
        Relationships: [
          {
            foreignKeyName: "day_closes_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      delivery_statement_lines: {
        Row: {
          branch_id: string
          day: string
          fee: number
          gross: number
          kind: string
          label: string | null
          line: number
          net: number
          ref: string | null
          statement_id: string
          tenant_id: string
        }
        Insert: {
          branch_id: string
          day: string
          fee: number
          gross: number
          kind: string
          label?: string | null
          line: number
          net: number
          ref?: string | null
          statement_id: string
          tenant_id: string
        }
        Update: {
          branch_id?: string
          day?: string
          fee?: number
          gross?: number
          kind?: string
          label?: string | null
          line?: number
          net?: number
          ref?: string | null
          statement_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "delivery_statement_lines_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "delivery_statement_lines_statement_id_tenant_id_fkey"
            columns: ["statement_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "delivery_statements"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      delivery_statements: {
        Row: {
          app: string
          branch_id: string
          columns: Json
          created_at: string
          created_by: string | null
          file_hash: string
          file_name: string
          from_day: string
          id: string
          net: number
          orders: number
          received: number | null
          tenant_id: string
          to_day: string
        }
        Insert: {
          app: string
          branch_id: string
          columns: Json
          created_at?: string
          created_by?: string | null
          file_hash: string
          file_name: string
          from_day: string
          id: string
          net: number
          orders: number
          received?: number | null
          tenant_id: string
          to_day: string
        }
        Update: {
          app?: string
          branch_id?: string
          columns?: Json
          created_at?: string
          created_by?: string | null
          file_hash?: string
          file_name?: string
          from_day?: string
          id?: string
          net?: number
          orders?: number
          received?: number | null
          tenant_id?: string
          to_day?: string
        }
        Relationships: [
          {
            foreignKeyName: "delivery_statements_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      dining_tables: {
        Row: {
          active: boolean
          area_id: string | null
          branch_id: string
          created_at: string
          id: string
          label: string
          layout: Json
          qr_token: string
          seats: number
          tenant_id: string
          zone: string | null
        }
        Insert: {
          active?: boolean
          area_id?: string | null
          branch_id: string
          created_at?: string
          id?: string
          label: string
          layout?: Json
          qr_token?: string
          seats?: number
          tenant_id: string
          zone?: string | null
        }
        Update: {
          active?: boolean
          area_id?: string | null
          branch_id?: string
          created_at?: string
          id?: string
          label?: string
          layout?: Json
          qr_token?: string
          seats?: number
          tenant_id?: string
          zone?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "dining_tables_area_id_branch_id_fkey"
            columns: ["area_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "floor_areas"
            referencedColumns: ["id", "branch_id"]
          },
          {
            foreignKeyName: "dining_tables_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      discount_presets: {
        Row: {
          active: boolean
          created_at: string
          id: string
          kind: string
          name: string
          sort: number
          tenant_id: string
          value: number
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          kind: string
          name: string
          sort?: number
          tenant_id: string
          value: number
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          kind?: string
          name?: string
          sort?: number
          tenant_id?: string
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "discount_presets_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      email_post_sends: {
        Row: {
          created_at: string
          customer_id: string
          error: string | null
          first_try_at: string | null
          id: string
          post_id: string
          sent_at: string | null
          status: string
          taken_at: string | null
          tenant_id: string
        }
        Insert: {
          created_at?: string
          customer_id: string
          error?: string | null
          first_try_at?: string | null
          id?: string
          post_id: string
          sent_at?: string | null
          status?: string
          taken_at?: string | null
          tenant_id: string
        }
        Update: {
          created_at?: string
          customer_id?: string
          error?: string | null
          first_try_at?: string | null
          id?: string
          post_id?: string
          sent_at?: string | null
          status?: string
          taken_at?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_post_sends_customer_id_tenant_id_fkey"
            columns: ["customer_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "email_post_sends_post_id_tenant_id_fkey"
            columns: ["post_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "member_posts"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      email_stops: {
        Row: {
          address_hash: string
          created_at: string
          reason: string
        }
        Insert: {
          address_hash: string
          created_at?: string
          reason: string
        }
        Update: {
          address_hash?: string
          created_at?: string
          reason?: string
        }
        Relationships: []
      }
      floor_areas: {
        Row: {
          branch_id: string
          created_at: string
          height_cm: number
          id: string
          name: string
          sort: number
          tenant_id: string
          updated_at: string
          version: number
          width_cm: number
        }
        Insert: {
          branch_id: string
          created_at?: string
          height_cm: number
          id?: string
          name: string
          sort?: number
          tenant_id: string
          updated_at?: string
          version?: number
          width_cm: number
        }
        Update: {
          branch_id?: string
          created_at?: string
          height_cm?: number
          id?: string
          name?: string
          sort?: number
          tenant_id?: string
          updated_at?: string
          version?: number
          width_cm?: number
        }
        Relationships: [
          {
            foreignKeyName: "floor_areas_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      floor_assets: {
        Row: {
          active: boolean
          color: string
          created_at: string
          height_cm: number
          icon: string | null
          id: string
          image_path: string | null
          name: string
          shape: string
          tenant_id: string
          width_cm: number
        }
        Insert: {
          active?: boolean
          color?: string
          created_at?: string
          height_cm: number
          icon?: string | null
          id?: string
          image_path?: string | null
          name: string
          shape?: string
          tenant_id: string
          width_cm: number
        }
        Update: {
          active?: boolean
          color?: string
          created_at?: string
          height_cm?: number
          icon?: string | null
          id?: string
          image_path?: string | null
          name?: string
          shape?: string
          tenant_id?: string
          width_cm?: number
        }
        Relationships: [
          {
            foreignKeyName: "floor_assets_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      floor_elements: {
        Row: {
          area_id: string
          asset_id: string | null
          branch_id: string
          color: string | null
          h: number
          id: string
          kind: Database["public"]["Enums"]["floor_element_kind"]
          label: string | null
          rotation: number
          sort: number
          tenant_id: string
          w: number
          x: number
          y: number
        }
        Insert: {
          area_id: string
          asset_id?: string | null
          branch_id: string
          color?: string | null
          h: number
          id?: string
          kind: Database["public"]["Enums"]["floor_element_kind"]
          label?: string | null
          rotation?: number
          sort?: number
          tenant_id: string
          w: number
          x: number
          y: number
        }
        Update: {
          area_id?: string
          asset_id?: string | null
          branch_id?: string
          color?: string | null
          h?: number
          id?: string
          kind?: Database["public"]["Enums"]["floor_element_kind"]
          label?: string | null
          rotation?: number
          sort?: number
          tenant_id?: string
          w?: number
          x?: number
          y?: number
        }
        Relationships: [
          {
            foreignKeyName: "floor_elements_area_id_branch_id_fkey"
            columns: ["area_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "floor_areas"
            referencedColumns: ["id", "branch_id"]
          },
          {
            foreignKeyName: "floor_elements_asset_id_tenant_id_fkey"
            columns: ["asset_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "floor_assets"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "floor_elements_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      ingredients: {
        Row: {
          active: boolean
          created_at: string
          id: string
          name: string
          tenant_id: string
          unit: string
          unit_cost: number | null
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          name: string
          tenant_id: string
          unit: string
          unit_cost?: number | null
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          name?: string
          tenant_id?: string
          unit?: string
          unit_cost?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "ingredients_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      kitchen_stations: {
        Row: {
          backup_receipt: boolean
          backup_station_id: string | null
          branch_id: string
          created_at: string
          id: string
          key: string
          name: string
          output: Database["public"]["Enums"]["station_output"]
          printer: Json | null
          tenant_id: string
        }
        Insert: {
          backup_receipt?: boolean
          backup_station_id?: string | null
          branch_id: string
          created_at?: string
          id?: string
          key: string
          name: string
          output?: Database["public"]["Enums"]["station_output"]
          printer?: Json | null
          tenant_id: string
        }
        Update: {
          backup_receipt?: boolean
          backup_station_id?: string | null
          branch_id?: string
          created_at?: string
          id?: string
          key?: string
          name?: string
          output?: Database["public"]["Enums"]["station_output"]
          printer?: Json | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "kitchen_stations_backup_fkey"
            columns: ["backup_station_id", "branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "kitchen_stations"
            referencedColumns: ["id", "branch_id", "tenant_id"]
          },
          {
            foreignKeyName: "kitchen_stations_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      legacy_sale_lines: {
        Row: {
          amount: number
          branch_id: string
          line_no: number
          menu_item_id: string | null
          name: string
          qty: number
          sale_id: string
          tenant_id: string
          unit_price: number
        }
        Insert: {
          amount: number
          branch_id: string
          line_no: number
          menu_item_id?: string | null
          name: string
          qty: number
          sale_id: string
          tenant_id: string
          unit_price: number
        }
        Update: {
          amount?: number
          branch_id?: string
          line_no?: number
          menu_item_id?: string | null
          name?: string
          qty?: number
          sale_id?: string
          tenant_id?: string
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "legacy_sale_lines_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "legacy_sale_lines_menu_item_id_tenant_id_fkey"
            columns: ["menu_item_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branch_menu"
            referencedColumns: ["menu_item_id", "tenant_id"]
          },
          {
            foreignKeyName: "legacy_sale_lines_menu_item_id_tenant_id_fkey"
            columns: ["menu_item_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "legacy_sale_lines_sale_id_tenant_id_fkey"
            columns: ["sale_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "legacy_sales"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      legacy_sales: {
        Row: {
          bill_no: string
          branch_id: string
          created_at: string
          discount: number
          id: string
          payment_method: string
          run_id: string
          service_charge: number
          sold_at: string
          source_system: string
          status: string
          subtotal: number
          tenant_id: string
          total: number
          vat: number
        }
        Insert: {
          bill_no: string
          branch_id: string
          created_at?: string
          discount?: number
          id: string
          payment_method: string
          run_id: string
          service_charge?: number
          sold_at: string
          source_system: string
          status: string
          subtotal: number
          tenant_id: string
          total: number
          vat?: number
        }
        Update: {
          bill_no?: string
          branch_id?: string
          created_at?: string
          discount?: number
          id?: string
          payment_method?: string
          run_id?: string
          service_charge?: number
          sold_at?: string
          source_system?: string
          status?: string
          subtotal?: number
          tenant_id?: string
          total?: number
          vat?: number
        }
        Relationships: [
          {
            foreignKeyName: "legacy_sales_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "legacy_sales_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      line_chat_branches: {
        Row: {
          branch_id: string
          chat_id: string
          tenant_id: string
        }
        Insert: {
          branch_id: string
          chat_id: string
          tenant_id: string
        }
        Update: {
          branch_id?: string
          chat_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "line_chat_branches_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "line_chat_branches_chat_id_tenant_id_fkey"
            columns: ["chat_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "line_chats"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      line_chats: {
        Row: {
          all_branches: boolean
          answers: boolean
          code_expires_at: string | null
          created_at: string
          created_by: string | null
          daily_at: string | null
          id: string
          kind: string | null
          label: string
          line_id: string | null
          link_code: string | null
          linked_at: string | null
          on_close: boolean
          show_cash: boolean
          show_sales: boolean
          tenant_id: string
        }
        Insert: {
          all_branches?: boolean
          answers?: boolean
          code_expires_at?: string | null
          created_at?: string
          created_by?: string | null
          daily_at?: string | null
          id?: string
          kind?: string | null
          label: string
          line_id?: string | null
          link_code?: string | null
          linked_at?: string | null
          on_close?: boolean
          show_cash?: boolean
          show_sales?: boolean
          tenant_id: string
        }
        Update: {
          all_branches?: boolean
          answers?: boolean
          code_expires_at?: string | null
          created_at?: string
          created_by?: string | null
          daily_at?: string | null
          id?: string
          kind?: string | null
          label?: string
          line_id?: string | null
          link_code?: string | null
          linked_at?: string | null
          on_close?: boolean
          show_cash?: boolean
          show_sales?: boolean
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "line_chats_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      line_coupon_sends: {
        Row: {
          code_id: string
          created_at: string
          created_by: string | null
          customer_id: string
          error: string | null
          first_try_at: string | null
          id: string
          promotion_id: string
          sent_at: string | null
          status: string
          taken_at: string | null
          tenant_id: string
        }
        Insert: {
          code_id: string
          created_at?: string
          created_by?: string | null
          customer_id: string
          error?: string | null
          first_try_at?: string | null
          id?: string
          promotion_id: string
          sent_at?: string | null
          status?: string
          taken_at?: string | null
          tenant_id: string
        }
        Update: {
          code_id?: string
          created_at?: string
          created_by?: string | null
          customer_id?: string
          error?: string | null
          first_try_at?: string | null
          id?: string
          promotion_id?: string
          sent_at?: string | null
          status?: string
          taken_at?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "line_coupon_sends_code_id_fkey"
            columns: ["code_id"]
            isOneToOne: false
            referencedRelation: "promotion_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "line_coupon_sends_customer_id_tenant_id_fkey"
            columns: ["customer_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "line_coupon_sends_promotion_id_tenant_id_fkey"
            columns: ["promotion_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "promotions"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      line_menu_links: {
        Row: {
          customer_id: string
          linked_at: string
          rich_menu_id: string | null
          tenant_id: string
        }
        Insert: {
          customer_id: string
          linked_at?: string
          rich_menu_id?: string | null
          tenant_id: string
        }
        Update: {
          customer_id?: string
          linked_at?: string
          rich_menu_id?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "line_menu_links_customer_id_tenant_id_fkey"
            columns: ["customer_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      line_menus: {
        Row: {
          buttons: string[]
          id: string
          image_path: string
          rich_menu_id: string
          tenant_id: string
          tier_id: string | null
          updated_at: string
        }
        Insert: {
          buttons: string[]
          id?: string
          image_path: string
          rich_menu_id: string
          tenant_id: string
          tier_id?: string | null
          updated_at?: string
        }
        Update: {
          buttons?: string[]
          id?: string
          image_path?: string
          rich_menu_id?: string
          tenant_id?: string
          tier_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "line_menus_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "line_menus_tier_id_tenant_id_fkey"
            columns: ["tier_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "member_tiers"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      line_post_sends: {
        Row: {
          created_at: string
          customer_id: string
          error: string | null
          first_try_at: string | null
          id: string
          post_id: string
          sent_at: string | null
          status: string
          taken_at: string | null
          tenant_id: string
        }
        Insert: {
          created_at?: string
          customer_id: string
          error?: string | null
          first_try_at?: string | null
          id?: string
          post_id: string
          sent_at?: string | null
          status?: string
          taken_at?: string | null
          tenant_id: string
        }
        Update: {
          created_at?: string
          customer_id?: string
          error?: string | null
          first_try_at?: string | null
          id?: string
          post_id?: string
          sent_at?: string | null
          status?: string
          taken_at?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "line_post_sends_customer_id_tenant_id_fkey"
            columns: ["customer_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "line_post_sends_post_id_tenant_id_fkey"
            columns: ["post_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "member_posts"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      line_reports: {
        Row: {
          attempts: number
          business_date: string
          chat_id: string
          created_at: string
          day_close_id: string | null
          error: string | null
          id: string
          kind: string
          sent_at: string | null
          status: string
          taken_at: string | null
          tenant_id: string
        }
        Insert: {
          attempts?: number
          business_date: string
          chat_id: string
          created_at?: string
          day_close_id?: string | null
          error?: string | null
          id?: string
          kind: string
          sent_at?: string | null
          status?: string
          taken_at?: string | null
          tenant_id: string
        }
        Update: {
          attempts?: number
          business_date?: string
          chat_id?: string
          created_at?: string
          day_close_id?: string | null
          error?: string | null
          id?: string
          kind?: string
          sent_at?: string | null
          status?: string
          taken_at?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "line_reports_chat_id_tenant_id_fkey"
            columns: ["chat_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "line_chats"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "line_reports_day_close_id_fkey"
            columns: ["day_close_id"]
            isOneToOne: false
            referencedRelation: "day_closes"
            referencedColumns: ["id"]
          },
        ]
      }
      line_settings: {
        Row: {
          bot_secret_id: string | null
          liff_id: string | null
          message_secret_id: string | null
          secret_set_at: string | null
          tenant_id: string
          token_set_at: string | null
          updated_at: string
        }
        Insert: {
          bot_secret_id?: string | null
          liff_id?: string | null
          message_secret_id?: string | null
          secret_set_at?: string | null
          tenant_id: string
          token_set_at?: string | null
          updated_at?: string
        }
        Update: {
          bot_secret_id?: string | null
          liff_id?: string | null
          message_secret_id?: string | null
          secret_set_at?: string | null
          tenant_id?: string
          token_set_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "line_settings_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      loyalty_programs: {
        Row: {
          baht_per_point: number
          enabled: boolean
          min_redeem: number
          point_value: number
          tenant_id: string
          updated_at: string
        }
        Insert: {
          baht_per_point?: number
          enabled?: boolean
          min_redeem?: number
          point_value?: number
          tenant_id: string
          updated_at?: string
        }
        Update: {
          baht_per_point?: number
          enabled?: boolean
          min_redeem?: number
          point_value?: number
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "loyalty_programs_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      market_sharing: {
        Row: {
          agreed_at: string
          agreed_by: string | null
          tenant_id: string
          terms_version: string
        }
        Insert: {
          agreed_at?: string
          agreed_by?: string | null
          tenant_id: string
          terms_version: string
        }
        Update: {
          agreed_at?: string
          agreed_by?: string | null
          tenant_id?: string
          terms_version?: string
        }
        Relationships: [
          {
            foreignKeyName: "market_sharing_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "market_sharing_terms_version_fkey"
            columns: ["terms_version"]
            isOneToOne: false
            referencedRelation: "market_terms"
            referencedColumns: ["version"]
          },
        ]
      }
      market_terms: {
        Row: {
          body: string
          published_at: string
          version: string
        }
        Insert: {
          body: string
          published_at?: string
          version: string
        }
        Update: {
          body?: string
          published_at?: string
          version?: string
        }
        Relationships: []
      }
      member_birthday_gifts: {
        Row: {
          code_id: string | null
          created_at: string
          customer_id: string
          tenant_id: string
          year: number
        }
        Insert: {
          code_id?: string | null
          created_at?: string
          customer_id: string
          tenant_id: string
          year: number
        }
        Update: {
          code_id?: string | null
          created_at?: string
          customer_id?: string
          tenant_id?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "member_birthday_gifts_code_id_fkey"
            columns: ["code_id"]
            isOneToOne: false
            referencedRelation: "promotion_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_birthday_gifts_customer_id_tenant_id_fkey"
            columns: ["customer_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      member_code_tries: {
        Row: {
          bad_tries: number
          customer_id: string
          since: string
          tenant_id: string
        }
        Insert: {
          bad_tries?: number
          customer_id: string
          since?: string
          tenant_id: string
        }
        Update: {
          bad_tries?: number
          customer_id?: string
          since?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_code_tries_customer_id_tenant_id_fkey"
            columns: ["customer_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      member_email_consents: {
        Row: {
          confirm_expires_at: string
          confirm_hash: string
          confirm_sent_at: string
          confirmed_at: string | null
          consent_at: string
          customer_id: string
          privacy_version: string
          tenant_id: string
        }
        Insert: {
          confirm_expires_at: string
          confirm_hash: string
          confirm_sent_at?: string
          confirmed_at?: string | null
          consent_at?: string
          customer_id: string
          privacy_version: string
          tenant_id: string
        }
        Update: {
          confirm_expires_at?: string
          confirm_hash?: string
          confirm_sent_at?: string
          confirmed_at?: string | null
          consent_at?: string
          customer_id?: string
          privacy_version?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_email_consents_customer_id_tenant_id_fkey"
            columns: ["customer_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      member_email_links: {
        Row: {
          address_hash: string
          created_at: string
          customer_id: string
          tenant_id: string
          token_hash: string
        }
        Insert: {
          address_hash: string
          created_at?: string
          customer_id: string
          tenant_id: string
          token_hash: string
        }
        Update: {
          address_hash?: string
          created_at?: string
          customer_id?: string
          tenant_id?: string
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_email_links_customer_id_tenant_id_fkey"
            columns: ["customer_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      member_posts: {
        Row: {
          active: boolean
          body: string | null
          created_at: string
          created_by: string | null
          ends_at: string | null
          id: string
          kind: string
          menu_item_id: string | null
          tenant_id: string
          title: string
        }
        Insert: {
          active?: boolean
          body?: string | null
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          id?: string
          kind: string
          menu_item_id?: string | null
          tenant_id: string
          title: string
        }
        Update: {
          active?: boolean
          body?: string | null
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          id?: string
          kind?: string
          menu_item_id?: string | null
          tenant_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_posts_menu_item_id_tenant_id_fkey"
            columns: ["menu_item_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branch_menu"
            referencedColumns: ["menu_item_id", "tenant_id"]
          },
          {
            foreignKeyName: "member_posts_menu_item_id_tenant_id_fkey"
            columns: ["menu_item_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "member_posts_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      member_saved_codes: {
        Row: {
          code_id: string
          created_at: string
          customer_id: string
          tenant_id: string
        }
        Insert: {
          code_id: string
          created_at?: string
          customer_id: string
          tenant_id: string
        }
        Update: {
          code_id?: string
          created_at?: string
          customer_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_saved_codes_code_id_tenant_id_fkey"
            columns: ["code_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "promotion_codes"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "member_saved_codes_customer_id_tenant_id_fkey"
            columns: ["customer_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      member_scan_codes: {
        Row: {
          code: string
          coupon: string | null
          customer_id: string
          expires_at: string
          tenant_id: string
        }
        Insert: {
          code: string
          coupon?: string | null
          customer_id: string
          expires_at?: string
          tenant_id: string
        }
        Update: {
          code?: string
          coupon?: string | null
          customer_id?: string
          expires_at?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_scan_codes_customer_id_tenant_id_fkey"
            columns: ["customer_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "member_scan_codes_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      member_tiers: {
        Row: {
          birthday_promotion_id: string | null
          created_at: string
          id: string
          min_spend: number
          name: string
          perks: string | null
          points_multiplier: number
          tenant_id: string
          updated_at: string
        }
        Insert: {
          birthday_promotion_id?: string | null
          created_at?: string
          id?: string
          min_spend: number
          name: string
          perks?: string | null
          points_multiplier?: number
          tenant_id: string
          updated_at?: string
        }
        Update: {
          birthday_promotion_id?: string | null
          created_at?: string
          id?: string
          min_spend?: number
          name?: string
          perks?: string | null
          points_multiplier?: number
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_tiers_birthday_promotion_id_tenant_id_fkey"
            columns: ["birthday_promotion_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "promotions"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "member_tiers_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_categories: {
        Row: {
          active: boolean
          created_at: string
          id: string
          name: string
          sort: number
          tenant_id: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          name: string
          sort?: number
          tenant_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          name?: string
          sort?: number
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_categories_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_item_branch_overrides: {
        Row: {
          available: boolean | null
          branch_id: string
          delivery_price: number | null
          menu_item_id: string
          price: number | null
          sold_out_by_stock: boolean
          sold_out_on: string | null
          station_key: string | null
          takeaway_price: number | null
          tenant_id: string
          updated_at: string
        }
        Insert: {
          available?: boolean | null
          branch_id: string
          delivery_price?: number | null
          menu_item_id: string
          price?: number | null
          sold_out_by_stock?: boolean
          sold_out_on?: string | null
          station_key?: string | null
          takeaway_price?: number | null
          tenant_id: string
          updated_at?: string
        }
        Update: {
          available?: boolean | null
          branch_id?: string
          delivery_price?: number | null
          menu_item_id?: string
          price?: number | null
          sold_out_by_stock?: boolean
          sold_out_on?: string | null
          station_key?: string | null
          takeaway_price?: number | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_item_branch_overrides_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "menu_item_branch_overrides_menu_item_id_tenant_id_fkey"
            columns: ["menu_item_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branch_menu"
            referencedColumns: ["menu_item_id", "tenant_id"]
          },
          {
            foreignKeyName: "menu_item_branch_overrides_menu_item_id_tenant_id_fkey"
            columns: ["menu_item_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      menu_item_modifier_groups: {
        Row: {
          group_id: string
          menu_item_id: string
          sort: number
          tenant_id: string
        }
        Insert: {
          group_id: string
          menu_item_id: string
          sort?: number
          tenant_id: string
        }
        Update: {
          group_id?: string
          menu_item_id?: string
          sort?: number
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_item_modifier_groups_group_id_tenant_id_fkey"
            columns: ["group_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "modifier_groups"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "menu_item_modifier_groups_menu_item_id_tenant_id_fkey"
            columns: ["menu_item_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branch_menu"
            referencedColumns: ["menu_item_id", "tenant_id"]
          },
          {
            foreignKeyName: "menu_item_modifier_groups_menu_item_id_tenant_id_fkey"
            columns: ["menu_item_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      menu_items: {
        Row: {
          active: boolean
          attributes: Json
          category_id: string | null
          created_at: string
          delivery_price: number | null
          description: string | null
          id: string
          image_path: string | null
          image_url: string | null
          name: string
          price: number
          sort: number
          station_key: string | null
          takeaway_price: number | null
          tenant_id: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          attributes?: Json
          category_id?: string | null
          created_at?: string
          delivery_price?: number | null
          description?: string | null
          id?: string
          image_path?: string | null
          image_url?: string | null
          name: string
          price: number
          sort?: number
          station_key?: string | null
          takeaway_price?: number | null
          tenant_id: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          attributes?: Json
          category_id?: string | null
          created_at?: string
          delivery_price?: number | null
          description?: string | null
          id?: string
          image_path?: string | null
          image_url?: string | null
          name?: string
          price?: number
          sort?: number
          station_key?: string | null
          takeaway_price?: number | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_items_category_id_tenant_id_fkey"
            columns: ["category_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "menu_categories"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "menu_items_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_time_links: {
        Row: {
          category_id: string | null
          id: string
          menu_item_id: string | null
          menu_time_id: string
          tenant_id: string
        }
        Insert: {
          category_id?: string | null
          id?: string
          menu_item_id?: string | null
          menu_time_id: string
          tenant_id: string
        }
        Update: {
          category_id?: string | null
          id?: string
          menu_item_id?: string | null
          menu_time_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_time_links_category_id_tenant_id_fkey"
            columns: ["category_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "menu_categories"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "menu_time_links_menu_item_id_tenant_id_fkey"
            columns: ["menu_item_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branch_menu"
            referencedColumns: ["menu_item_id", "tenant_id"]
          },
          {
            foreignKeyName: "menu_time_links_menu_item_id_tenant_id_fkey"
            columns: ["menu_item_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "menu_time_links_menu_time_id_tenant_id_fkey"
            columns: ["menu_time_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "menu_times"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "menu_time_links_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_times: {
        Row: {
          days: number[]
          ends: string
          id: string
          name: string
          starts: string
          tenant_id: string
          updated_at: string
        }
        Insert: {
          days: number[]
          ends: string
          id?: string
          name: string
          starts: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          days?: number[]
          ends?: string
          id?: string
          name?: string
          starts?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_times_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      modifier_groups: {
        Row: {
          active: boolean
          created_at: string
          id: string
          max_select: number
          min_select: number
          name: string
          sort: number
          tenant_id: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          max_select?: number
          min_select?: number
          name: string
          sort?: number
          tenant_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          max_select?: number
          min_select?: number
          name?: string
          sort?: number
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "modifier_groups_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      modifier_options: {
        Row: {
          active: boolean
          group_id: string
          id: string
          name: string
          price_delta: number
          sort: number
          tenant_id: string
        }
        Insert: {
          active?: boolean
          group_id: string
          id?: string
          name: string
          price_delta?: number
          sort?: number
          tenant_id: string
        }
        Update: {
          active?: boolean
          group_id?: string
          id?: string
          name?: string
          price_delta?: number
          sort?: number
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "modifier_options_group_id_tenant_id_fkey"
            columns: ["group_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "modifier_groups"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string
          created_at: string
          id: string
          kind: string
          link: string | null
          read_at: string | null
          tenant_id: string | null
          title: string
          user_id: string
        }
        Insert: {
          body?: string
          created_at?: string
          id?: string
          kind: string
          link?: string | null
          read_at?: string | null
          tenant_id?: string | null
          title: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          kind?: string
          link?: string | null
          read_at?: string | null
          tenant_id?: string | null
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      offline_payments: {
        Row: {
          amount: number
          bill_id: string | null
          branch_id: string
          client_taken_at: string
          device_id: string | null
          drawer_id: string | null
          id: string
          label: string
          lines: Json
          problem: string | null
          reasons: string[]
          resolution_note: string | null
          resolved_at: string | null
          resolved_by: string | null
          server_total: number | null
          session_ref: string
          status: string
          synced_at: string
          synced_by: string
          taken_at: string
          taken_by: string
          tenant_id: string
          tendered: number
        }
        Insert: {
          amount: number
          bill_id?: string | null
          branch_id: string
          client_taken_at: string
          device_id?: string | null
          drawer_id?: string | null
          id: string
          label?: string
          lines?: Json
          problem?: string | null
          reasons?: string[]
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          server_total?: number | null
          session_ref: string
          status: string
          synced_at?: string
          synced_by: string
          taken_at: string
          taken_by: string
          tenant_id: string
          tendered: number
        }
        Update: {
          amount?: number
          bill_id?: string | null
          branch_id?: string
          client_taken_at?: string
          device_id?: string | null
          drawer_id?: string | null
          id?: string
          label?: string
          lines?: Json
          problem?: string | null
          reasons?: string[]
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          server_total?: number | null
          session_ref?: string
          status?: string
          synced_at?: string
          synced_by?: string
          taken_at?: string
          taken_by?: string
          tenant_id?: string
          tendered?: number
        }
        Relationships: [
          {
            foreignKeyName: "offline_payments_bill_id_tenant_id_fkey"
            columns: ["bill_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "bills"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "offline_payments_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "offline_payments_drawer_id_tenant_id_fkey"
            columns: ["drawer_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "cash_drawer_sessions"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      order_items: {
        Row: {
          branch_id: string
          buffet_included: boolean
          created_at: string
          id: string
          menu_item_id: string | null
          modifiers: Json
          name: string
          note: string | null
          order_id: string
          qty: number
          station_key: string | null
          status: Database["public"]["Enums"]["order_item_status"]
          status_at: string
          tenant_id: string
          unit_price: number
          void_reason: string | null
          voided_by: string | null
        }
        Insert: {
          branch_id: string
          buffet_included?: boolean
          created_at?: string
          id: string
          menu_item_id?: string | null
          modifiers?: Json
          name: string
          note?: string | null
          order_id: string
          qty: number
          station_key?: string | null
          status?: Database["public"]["Enums"]["order_item_status"]
          status_at?: string
          tenant_id: string
          unit_price: number
          void_reason?: string | null
          voided_by?: string | null
        }
        Update: {
          branch_id?: string
          buffet_included?: boolean
          created_at?: string
          id?: string
          menu_item_id?: string | null
          modifiers?: Json
          name?: string
          note?: string | null
          order_id?: string
          qty?: number
          station_key?: string | null
          status?: Database["public"]["Enums"]["order_item_status"]
          status_at?: string
          tenant_id?: string
          unit_price?: number
          void_reason?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "order_items_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "order_items_menu_item_id_tenant_id_fkey"
            columns: ["menu_item_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branch_menu"
            referencedColumns: ["menu_item_id", "tenant_id"]
          },
          {
            foreignKeyName: "order_items_menu_item_id_tenant_id_fkey"
            columns: ["menu_item_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "order_items_order_id_tenant_id_fkey"
            columns: ["order_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      orders: {
        Row: {
          branch_id: string
          channel: Database["public"]["Enums"]["order_channel"]
          client_created_at: string
          created_at: string
          customer_ref: string | null
          delivery_app: string | null
          delivery_ref: string | null
          device_id: string | null
          id: string
          note: string | null
          pay_timing: Database["public"]["Enums"]["pay_timing"]
          placed_by: string | null
          session_id: string | null
          status: Database["public"]["Enums"]["order_status"]
          tenant_id: string
          ticket_printed_at: string | null
        }
        Insert: {
          branch_id: string
          channel: Database["public"]["Enums"]["order_channel"]
          client_created_at: string
          created_at?: string
          customer_ref?: string | null
          delivery_app?: string | null
          delivery_ref?: string | null
          device_id?: string | null
          id: string
          note?: string | null
          pay_timing?: Database["public"]["Enums"]["pay_timing"]
          placed_by?: string | null
          session_id?: string | null
          status?: Database["public"]["Enums"]["order_status"]
          tenant_id: string
          ticket_printed_at?: string | null
        }
        Update: {
          branch_id?: string
          channel?: Database["public"]["Enums"]["order_channel"]
          client_created_at?: string
          created_at?: string
          customer_ref?: string | null
          delivery_app?: string | null
          delivery_ref?: string | null
          device_id?: string | null
          id?: string
          note?: string | null
          pay_timing?: Database["public"]["Enums"]["pay_timing"]
          placed_by?: string | null
          session_id?: string | null
          status?: Database["public"]["Enums"]["order_status"]
          tenant_id?: string
          ticket_printed_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "orders_session_id_tenant_id_fkey"
            columns: ["session_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "table_sessions"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      partner_billing: {
        Row: {
          cycle: string
          due_day: number
          due_on: string
          fee: number
          last_paid_at: string | null
          partner_id: string
          tenant_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          cycle: string
          due_day: number
          due_on: string
          fee: number
          last_paid_at?: string | null
          partner_id: string
          tenant_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          cycle?: string
          due_day?: number
          due_on?: string
          fee?: number
          last_paid_at?: string | null
          partner_id?: string
          tenant_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "partner_billing_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_billing_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_invitations: {
        Row: {
          accepted_at: string | null
          accepted_by: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          partner_id: string
          token_hash: string
        }
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          partner_id: string
          token_hash: string
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          partner_id?: string
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_invitations_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_members: {
        Row: {
          created_at: string
          partner_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          partner_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          partner_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_members_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_receipts: {
        Row: {
          amount: number
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          cycle: string
          due_day: number
          due_on: string
          id: string
          partner_id: string
          prev_paid_at: string | null
          received_at: string
          recorded_by: string | null
          shop_name: string
          tenant_id: string | null
        }
        Insert: {
          amount: number
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          cycle: string
          due_day: number
          due_on: string
          id?: string
          partner_id: string
          prev_paid_at?: string | null
          received_at?: string
          recorded_by?: string | null
          shop_name: string
          tenant_id?: string | null
        }
        Update: {
          amount?: number
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          cycle?: string
          due_day?: number
          due_on?: string
          id?: string
          partner_id?: string
          prev_paid_at?: string | null
          received_at?: string
          recorded_by?: string | null
          shop_name?: string
          tenant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "partner_receipts_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_receipts_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      partners: {
        Row: {
          active: boolean
          commission_rate: number
          created_at: string
          id: string
          name: string
        }
        Insert: {
          active?: boolean
          commission_rate?: number
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          active?: boolean
          commission_rate?: number
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      payments: {
        Row: {
          amount: number
          bill_id: string
          branch_id: string
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          id: string
          method: Database["public"]["Enums"]["payment_method"]
          received_by: string | null
          reference: string | null
          status: Database["public"]["Enums"]["payment_status"]
          tenant_id: string
        }
        Insert: {
          amount: number
          bill_id: string
          branch_id: string
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          id: string
          method: Database["public"]["Enums"]["payment_method"]
          received_by?: string | null
          reference?: string | null
          status?: Database["public"]["Enums"]["payment_status"]
          tenant_id: string
        }
        Update: {
          amount?: number
          bill_id?: string
          branch_id?: string
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          id?: string
          method?: Database["public"]["Enums"]["payment_method"]
          received_by?: string | null
          reference?: string | null
          status?: Database["public"]["Enums"]["payment_status"]
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_bill_id_tenant_id_fkey"
            columns: ["bill_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "bills"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "payments_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      permissions: {
        Row: {
          description: string
          key: string
        }
        Insert: {
          description: string
          key: string
        }
        Update: {
          description?: string
          key?: string
        }
        Relationships: []
      }
      pickup_displays: {
        Row: {
          branch_id: string
          created_at: string
          tenant_id: string
          token: string
        }
        Insert: {
          branch_id: string
          created_at?: string
          tenant_id: string
          token?: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          tenant_id?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "pickup_displays_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      pickup_tickets: {
        Row: {
          branch_id: string
          called_at: string | null
          calls: number
          collected_at: string | null
          created_at: string
          day: string
          number: number
          order_id: string
          state: string
          tenant_id: string
        }
        Insert: {
          branch_id: string
          called_at?: string | null
          calls?: number
          collected_at?: string | null
          created_at?: string
          day: string
          number: number
          order_id: string
          state?: string
          tenant_id: string
        }
        Update: {
          branch_id?: string
          called_at?: string | null
          calls?: number
          collected_at?: string | null
          created_at?: string
          day?: string
          number?: number
          order_id?: string
          state?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pickup_tickets_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "pickup_tickets_order_id_tenant_id_fkey"
            columns: ["order_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      plan_log: {
        Row: {
          after: Json
          at: string
          before: Json | null
          by_user: string | null
          id: number
          plan_key: string
          tenant_id: string | null
        }
        Insert: {
          after: Json
          at?: string
          before?: Json | null
          by_user?: string | null
          id?: never
          plan_key: string
          tenant_id?: string | null
        }
        Update: {
          after?: Json
          at?: string
          before?: Json | null
          by_user?: string | null
          id?: never
          plan_key?: string
          tenant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "plan_log_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      plans: {
        Row: {
          branch_quota: number
          features: Json
          key: string
          min_branches: number
          monthly_price: number | null
          name: string
          per_branch: boolean
          price_raised_at: string | null
          published: boolean
          updated_at: string
          yearly_price: number | null
        }
        Insert: {
          branch_quota: number
          features?: Json
          key: string
          min_branches?: number
          monthly_price?: number | null
          name: string
          per_branch?: boolean
          price_raised_at?: string | null
          published?: boolean
          updated_at?: string
          yearly_price?: number | null
        }
        Update: {
          branch_quota?: number
          features?: Json
          key?: string
          min_branches?: number
          monthly_price?: number | null
          name?: string
          per_branch?: boolean
          price_raised_at?: string | null
          published?: boolean
          updated_at?: string
          yearly_price?: number | null
        }
        Relationships: []
      }
      platform_staff: {
        Row: {
          active: boolean
          created_at: string
          role: Database["public"]["Enums"]["platform_role"]
          user_id: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          role: Database["public"]["Enums"]["platform_role"]
          user_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          role?: Database["public"]["Enums"]["platform_role"]
          user_id?: string
        }
        Relationships: []
      }
      points_ledger: {
        Row: {
          bill_id: string | null
          created_at: string
          created_by: string | null
          customer_id: string
          delta: number
          id: string
          kind: string
          note: string | null
          tenant_id: string
        }
        Insert: {
          bill_id?: string | null
          created_at?: string
          created_by?: string | null
          customer_id: string
          delta: number
          id?: string
          kind: string
          note?: string | null
          tenant_id: string
        }
        Update: {
          bill_id?: string | null
          created_at?: string
          created_by?: string | null
          customer_id?: string
          delta?: number
          id?: string
          kind?: string
          note?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "points_ledger_bill_id_fkey"
            columns: ["bill_id"]
            isOneToOne: false
            referencedRelation: "bills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "points_ledger_customer_id_tenant_id_fkey"
            columns: ["customer_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      pos_devices: {
        Row: {
          branch_id: string
          created_at: string
          created_by: string | null
          id: string
          last_seen_at: string | null
          name: string
          revoked_at: string | null
          revoked_by: string | null
          secret_hash: string
          tenant_id: string
        }
        Insert: {
          branch_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          last_seen_at?: string | null
          name: string
          revoked_at?: string | null
          revoked_by?: string | null
          secret_hash: string
          tenant_id: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          last_seen_at?: string | null
          name?: string
          revoked_at?: string | null
          revoked_by?: string | null
          secret_hash?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pos_devices_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      preorder_links: {
        Row: {
          preorder_id: string
          token: string
        }
        Insert: {
          preorder_id: string
          token?: string
        }
        Update: {
          preorder_id?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "preorder_links_preorder_id_fkey"
            columns: ["preorder_id"]
            isOneToOne: true
            referencedRelation: "preorders"
            referencedColumns: ["id"]
          },
        ]
      }
      preorder_settings: {
        Row: {
          branch_id: string
          days: number[]
          delivery: boolean
          delivery_area: string | null
          delivery_fee: number
          delivery_min: number
          last_time: string
          lead_minutes: number
          max_days_ahead: number
          max_per_slot: number | null
          note: string | null
          open_time: string
          pickup: boolean
          slot_minutes: number
          tenant_id: string
          updated_at: string
        }
        Insert: {
          branch_id: string
          days?: number[]
          delivery?: boolean
          delivery_area?: string | null
          delivery_fee?: number
          delivery_min?: number
          last_time?: string
          lead_minutes?: number
          max_days_ahead?: number
          max_per_slot?: number | null
          note?: string | null
          open_time?: string
          pickup?: boolean
          slot_minutes?: number
          tenant_id: string
          updated_at?: string
        }
        Update: {
          branch_id?: string
          days?: number[]
          delivery?: boolean
          delivery_area?: string | null
          delivery_fee?: number
          delivery_min?: number
          last_time?: string
          lead_minutes?: number
          max_days_ahead?: number
          max_per_slot?: number | null
          note?: string | null
          open_time?: string
          pickup?: boolean
          slot_minutes?: number
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "preorder_settings_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      preorders: {
        Row: {
          address: string | null
          branch_id: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          delivery_fee: number
          id: string
          items: Json
          mode: string
          name: string | null
          note: string | null
          phone: string | null
          privacy_notice_version: string
          reason: string | null
          status: string
          tenant_id: string
          total: number
          wanted_at: string
        }
        Insert: {
          address?: string | null
          branch_id: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          delivery_fee?: number
          id: string
          items: Json
          mode: string
          name?: string | null
          note?: string | null
          phone?: string | null
          privacy_notice_version: string
          reason?: string | null
          status?: string
          tenant_id: string
          total: number
          wanted_at: string
        }
        Update: {
          address?: string | null
          branch_id?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          delivery_fee?: number
          id?: string
          items?: Json
          mode?: string
          name?: string | null
          note?: string | null
          phone?: string | null
          privacy_notice_version?: string
          reason?: string | null
          status?: string
          tenant_id?: string
          total?: number
          wanted_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "preorders_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      print_bridges: {
        Row: {
          branch_id: string
          created_at: string
          created_by: string | null
          id: string
          last_seen_at: string | null
          name: string
          nudge_channel: string
          revoked_at: string | null
          tenant_id: string
          token_hash: string
        }
        Insert: {
          branch_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          last_seen_at?: string | null
          name: string
          nudge_channel?: string
          revoked_at?: string | null
          tenant_id: string
          token_hash: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          last_seen_at?: string | null
          name?: string
          nudge_channel?: string
          revoked_at?: string | null
          tenant_id?: string
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "print_bridges_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      print_jobs: {
        Row: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          attempts: number
          auto_moved_at: string | null
          bill_id: string | null
          branch_id: string
          claimed_at: string | null
          claimed_by: string | null
          created_at: string
          error: string | null
          id: string
          kind: string
          may_repeat: boolean
          moved_from: Json | null
          order_id: string | null
          payload: Json
          printed_at: string | null
          queued_at: string
          status: Database["public"]["Enums"]["print_job_status"]
          target: Json
          tenant_id: string
        }
        Insert: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          attempts?: number
          auto_moved_at?: string | null
          bill_id?: string | null
          branch_id: string
          claimed_at?: string | null
          claimed_by?: string | null
          created_at?: string
          error?: string | null
          id?: string
          kind: string
          may_repeat?: boolean
          moved_from?: Json | null
          order_id?: string | null
          payload: Json
          printed_at?: string | null
          queued_at?: string
          status?: Database["public"]["Enums"]["print_job_status"]
          target: Json
          tenant_id: string
        }
        Update: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          attempts?: number
          auto_moved_at?: string | null
          bill_id?: string | null
          branch_id?: string
          claimed_at?: string | null
          claimed_by?: string | null
          created_at?: string
          error?: string | null
          id?: string
          kind?: string
          may_repeat?: boolean
          moved_from?: Json | null
          order_id?: string | null
          payload?: Json
          printed_at?: string | null
          queued_at?: string
          status?: Database["public"]["Enums"]["print_job_status"]
          target?: Json
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "print_jobs_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "print_jobs_claimed_by_fkey"
            columns: ["claimed_by"]
            isOneToOne: false
            referencedRelation: "print_bridges"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_path: string | null
          created_at: string
          display_name: string | null
          phone: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          avatar_path?: string | null
          created_at?: string
          display_name?: string | null
          phone?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          avatar_path?: string | null
          created_at?: string
          display_name?: string | null
          phone?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      promotion_branches: {
        Row: {
          branch_id: string
          promotion_id: string
          tenant_id: string
        }
        Insert: {
          branch_id: string
          promotion_id: string
          tenant_id: string
        }
        Update: {
          branch_id?: string
          promotion_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "promotion_branches_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "promotion_branches_promotion_id_tenant_id_fkey"
            columns: ["promotion_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "promotions"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      promotion_codes: {
        Row: {
          code: string
          created_at: string
          customer_id: string | null
          expires_at: string | null
          id: string
          max_uses: number | null
          promotion_id: string
          revoked_at: string | null
          source: string
          tenant_id: string
          uses: number
        }
        Insert: {
          code: string
          created_at?: string
          customer_id?: string | null
          expires_at?: string | null
          id?: string
          max_uses?: number | null
          promotion_id: string
          revoked_at?: string | null
          source?: string
          tenant_id: string
          uses?: number
        }
        Update: {
          code?: string
          created_at?: string
          customer_id?: string | null
          expires_at?: string | null
          id?: string
          max_uses?: number | null
          promotion_id?: string
          revoked_at?: string | null
          source?: string
          tenant_id?: string
          uses?: number
        }
        Relationships: [
          {
            foreignKeyName: "promotion_codes_customer_id_tenant_id_fkey"
            columns: ["customer_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "promotion_codes_promotion_id_tenant_id_fkey"
            columns: ["promotion_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "promotions"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      promotion_redemptions: {
        Row: {
          amount: number
          bill_id: string
          bill_total: number
          branch_id: string
          code_id: string | null
          created_at: string
          customer_id: string | null
          id: string
          promotion_id: string
          tenant_id: string
        }
        Insert: {
          amount: number
          bill_id: string
          bill_total: number
          branch_id: string
          code_id?: string | null
          created_at?: string
          customer_id?: string | null
          id?: string
          promotion_id: string
          tenant_id: string
        }
        Update: {
          amount?: number
          bill_id?: string
          bill_total?: number
          branch_id?: string
          code_id?: string | null
          created_at?: string
          customer_id?: string | null
          id?: string
          promotion_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "promotion_redemptions_bill_id_fkey"
            columns: ["bill_id"]
            isOneToOne: true
            referencedRelation: "bills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "promotion_redemptions_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "promotion_redemptions_code_id_fkey"
            columns: ["code_id"]
            isOneToOne: false
            referencedRelation: "promotion_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "promotion_redemptions_customer_id_tenant_id_fkey"
            columns: ["customer_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "promotion_redemptions_promotion_id_tenant_id_fkey"
            columns: ["promotion_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "promotions"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      promotions: {
        Row: {
          active: boolean
          all_branches: boolean
          audience: string
          combine_with_discount: boolean
          combine_with_points: boolean
          created_at: string
          created_by: string | null
          description: string | null
          ends_at: string | null
          id: string
          image_path: string | null
          kind: string
          max_discount: number | null
          members_only: boolean
          min_subtotal: number
          min_tier_id: string | null
          name: string
          per_customer_limit: number | null
          show_to_members: boolean
          starts_at: string | null
          tenant_id: string
          updated_at: string
          usage_limit: number | null
          value: number
        }
        Insert: {
          active?: boolean
          all_branches?: boolean
          audience?: string
          combine_with_discount?: boolean
          combine_with_points?: boolean
          created_at?: string
          created_by?: string | null
          description?: string | null
          ends_at?: string | null
          id?: string
          image_path?: string | null
          kind: string
          max_discount?: number | null
          members_only?: boolean
          min_subtotal?: number
          min_tier_id?: string | null
          name: string
          per_customer_limit?: number | null
          show_to_members?: boolean
          starts_at?: string | null
          tenant_id: string
          updated_at?: string
          usage_limit?: number | null
          value: number
        }
        Update: {
          active?: boolean
          all_branches?: boolean
          audience?: string
          combine_with_discount?: boolean
          combine_with_points?: boolean
          created_at?: string
          created_by?: string | null
          description?: string | null
          ends_at?: string | null
          id?: string
          image_path?: string | null
          kind?: string
          max_discount?: number | null
          members_only?: boolean
          min_subtotal?: number
          min_tier_id?: string | null
          name?: string
          per_customer_limit?: number | null
          show_to_members?: boolean
          starts_at?: string | null
          tenant_id?: string
          updated_at?: string
          usage_limit?: number | null
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "promotions_min_tier_fkey"
            columns: ["min_tier_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "member_tiers"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "promotions_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      qr_order_requests: {
        Row: {
          branch_id: string
          created_at: string
          customer_ref: string | null
          decided_at: string | null
          decided_by: string | null
          id: string
          items: Json
          note: string | null
          reason: string | null
          session_id: string
          status: string
          table_id: string | null
          tenant_id: string
        }
        Insert: {
          branch_id: string
          created_at?: string
          customer_ref?: string | null
          decided_at?: string | null
          decided_by?: string | null
          id: string
          items: Json
          note?: string | null
          reason?: string | null
          session_id: string
          status?: string
          table_id?: string | null
          tenant_id: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          customer_ref?: string | null
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          items?: Json
          note?: string | null
          reason?: string | null
          session_id?: string
          status?: string
          table_id?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "qr_order_requests_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "qr_order_requests_session_id_tenant_id_fkey"
            columns: ["session_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "table_sessions"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "qr_order_requests_table_id_tenant_id_fkey"
            columns: ["table_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "dining_tables"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      recipe_lines: {
        Row: {
          ingredient_id: string
          menu_item_id: string
          qty: number
          tenant_id: string
        }
        Insert: {
          ingredient_id: string
          menu_item_id: string
          qty: number
          tenant_id: string
        }
        Update: {
          ingredient_id?: string
          menu_item_id?: string
          qty?: number
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recipe_lines_ingredient_id_tenant_id_fkey"
            columns: ["ingredient_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "ingredients"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "recipe_lines_menu_item_id_tenant_id_fkey"
            columns: ["menu_item_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branch_menu"
            referencedColumns: ["menu_item_id", "tenant_id"]
          },
          {
            foreignKeyName: "recipe_lines_menu_item_id_tenant_id_fkey"
            columns: ["menu_item_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      referral_claims: {
        Row: {
          created_at: string
          friend_id: string
          referrer_id: string
          tenant_id: string
        }
        Insert: {
          created_at?: string
          friend_id: string
          referrer_id: string
          tenant_id: string
        }
        Update: {
          created_at?: string
          friend_id?: string
          referrer_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "referral_claims_friend_id_tenant_id_fkey"
            columns: ["friend_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "referral_claims_referrer_id_tenant_id_fkey"
            columns: ["referrer_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      referral_programs: {
        Row: {
          enabled: boolean
          friend_promotion_id: string | null
          monthly_reward_cap: number
          new_member_days: number
          reward_promotion_id: string | null
          tenant_id: string
          updated_at: string
        }
        Insert: {
          enabled?: boolean
          friend_promotion_id?: string | null
          monthly_reward_cap?: number
          new_member_days?: number
          reward_promotion_id?: string | null
          tenant_id: string
          updated_at?: string
        }
        Update: {
          enabled?: boolean
          friend_promotion_id?: string | null
          monthly_reward_cap?: number
          new_member_days?: number
          reward_promotion_id?: string | null
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "referral_programs_friend_promotion_id_tenant_id_fkey"
            columns: ["friend_promotion_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "promotions"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "referral_programs_reward_promotion_id_tenant_id_fkey"
            columns: ["reward_promotion_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "promotions"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "referral_programs_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      referrals: {
        Row: {
          bill_id: string | null
          created_at: string
          id: string
          referee_id: string
          referrer_id: string
          reward_code_id: string | null
          status: string
          tenant_id: string
        }
        Insert: {
          bill_id?: string | null
          created_at?: string
          id?: string
          referee_id: string
          referrer_id: string
          reward_code_id?: string | null
          status: string
          tenant_id: string
        }
        Update: {
          bill_id?: string | null
          created_at?: string
          id?: string
          referee_id?: string
          referrer_id?: string
          reward_code_id?: string | null
          status?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "referrals_bill_id_fkey"
            columns: ["bill_id"]
            isOneToOne: false
            referencedRelation: "bills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_referee_id_tenant_id_fkey"
            columns: ["referee_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "referrals_referrer_id_tenant_id_fkey"
            columns: ["referrer_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "referrals_reward_code_id_fkey"
            columns: ["reward_code_id"]
            isOneToOne: false
            referencedRelation: "promotion_codes"
            referencedColumns: ["id"]
          },
        ]
      }
      reservation_links: {
        Row: {
          reservation_id: string
          token: string
        }
        Insert: {
          reservation_id: string
          token?: string
        }
        Update: {
          reservation_id?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "reservation_links_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: true
            referencedRelation: "reservations"
            referencedColumns: ["id"]
          },
        ]
      }
      reservation_settings: {
        Row: {
          branch_id: string
          days: number[]
          duration_minutes: number
          enabled: boolean
          grace_minutes: number
          last_time: string
          max_days_ahead: number
          max_party: number
          min_lead_minutes: number
          note: string | null
          open_time: string
          slot_minutes: number
          tenant_id: string
          updated_at: string
        }
        Insert: {
          branch_id: string
          days?: number[]
          duration_minutes?: number
          enabled?: boolean
          grace_minutes?: number
          last_time?: string
          max_days_ahead?: number
          max_party?: number
          min_lead_minutes?: number
          note?: string | null
          open_time?: string
          slot_minutes?: number
          tenant_id: string
          updated_at?: string
        }
        Update: {
          branch_id?: string
          days?: number[]
          duration_minutes?: number
          enabled?: boolean
          grace_minutes?: number
          last_time?: string
          max_days_ahead?: number
          max_party?: number
          min_lead_minutes?: number
          note?: string | null
          open_time?: string
          slot_minutes?: number
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "reservation_settings_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      reservation_tables: {
        Row: {
          during: unknown
          held: boolean
          reservation_id: string
          table_id: string
          tenant_id: string
        }
        Insert: {
          during: unknown
          held?: boolean
          reservation_id: string
          table_id: string
          tenant_id: string
        }
        Update: {
          during?: unknown
          held?: boolean
          reservation_id?: string
          table_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reservation_tables_reservation_id_tenant_id_fkey"
            columns: ["reservation_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "reservations"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "reservation_tables_table_id_tenant_id_fkey"
            columns: ["table_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "dining_tables"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      reservations: {
        Row: {
          area_id: string | null
          branch_id: string
          created_at: string
          created_by: string | null
          customer_id: string | null
          ends_at: string
          id: string
          name: string | null
          note: string | null
          party: number
          phone: string | null
          privacy_notice_version: string | null
          session_id: string | null
          source: string
          starts_at: string
          status: string
          tenant_id: string
          updated_at: string
        }
        Insert: {
          area_id?: string | null
          branch_id: string
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          ends_at: string
          id?: string
          name?: string | null
          note?: string | null
          party: number
          phone?: string | null
          privacy_notice_version?: string | null
          session_id?: string | null
          source: string
          starts_at: string
          status?: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          area_id?: string | null
          branch_id?: string
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          ends_at?: string
          id?: string
          name?: string | null
          note?: string | null
          party?: number
          phone?: string | null
          privacy_notice_version?: string | null
          session_id?: string | null
          source?: string
          starts_at?: string
          status?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "reservations_area_id_branch_id_fkey"
            columns: ["area_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "floor_areas"
            referencedColumns: ["id", "branch_id"]
          },
          {
            foreignKeyName: "reservations_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "reservations_customer_id_tenant_id_fkey"
            columns: ["customer_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "reservations_session_id_tenant_id_fkey"
            columns: ["session_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "table_sessions"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      reward_redemptions: {
        Row: {
          code_id: string | null
          created_at: string
          customer_id: string
          id: string
          points: number
          promotion_id: string
          tenant_id: string
        }
        Insert: {
          code_id?: string | null
          created_at?: string
          customer_id: string
          id: string
          points: number
          promotion_id: string
          tenant_id: string
        }
        Update: {
          code_id?: string | null
          created_at?: string
          customer_id?: string
          id?: string
          points?: number
          promotion_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reward_redemptions_code_id_fkey"
            columns: ["code_id"]
            isOneToOne: false
            referencedRelation: "promotion_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reward_redemptions_customer_id_tenant_id_fkey"
            columns: ["customer_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "reward_redemptions_promotion_id_tenant_id_fkey"
            columns: ["promotion_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "promotions"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      rewards: {
        Row: {
          active: boolean
          created_at: string
          id: string
          points: number
          promotion_id: string
          stock: number | null
          tenant_id: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          points: number
          promotion_id: string
          stock?: number | null
          tenant_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          points?: number
          promotion_id?: string
          stock?: number | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rewards_promotion_id_tenant_id_fkey"
            columns: ["promotion_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "promotions"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "rewards_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      role_assignments: {
        Row: {
          branch_id: string | null
          created_at: string
          created_by: string | null
          ended_reason: string | null
          ends_at: string | null
          id: string
          kind: Database["public"]["Enums"]["assignment_kind"]
          role_key: string
          starts_at: string
          tenant_id: string
          transfer_request_id: string | null
          user_id: string
        }
        Insert: {
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          ended_reason?: string | null
          ends_at?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["assignment_kind"]
          role_key: string
          starts_at?: string
          tenant_id: string
          transfer_request_id?: string | null
          user_id: string
        }
        Update: {
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          ended_reason?: string | null
          ends_at?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["assignment_kind"]
          role_key?: string
          starts_at?: string
          tenant_id?: string
          transfer_request_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "role_assignments_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "role_assignments_role_key_fkey"
            columns: ["role_key"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "role_assignments_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "role_assignments_transfer_request_id_fkey"
            columns: ["transfer_request_id"]
            isOneToOne: false
            referencedRelation: "staff_transfer_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      role_permissions: {
        Row: {
          permission_key: string
          role_key: string
        }
        Insert: {
          permission_key: string
          role_key: string
        }
        Update: {
          permission_key?: string
          role_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "role_permissions_permission_key_fkey"
            columns: ["permission_key"]
            isOneToOne: false
            referencedRelation: "permissions"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "role_permissions_role_key_fkey"
            columns: ["role_key"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["key"]
          },
        ]
      }
      roles: {
        Row: {
          key: string
          name: string
          rank: number
          scope: Database["public"]["Enums"]["role_scope"]
          single_branch: boolean
        }
        Insert: {
          key: string
          name: string
          rank: number
          scope: Database["public"]["Enums"]["role_scope"]
          single_branch?: boolean
        }
        Update: {
          key?: string
          name?: string
          rank?: number
          scope?: Database["public"]["Enums"]["role_scope"]
          single_branch?: boolean
        }
        Relationships: []
      }
      sales_leads: {
        Row: {
          assigned_to: string | null
          branch_count: number | null
          consented_at: string
          contact_name: string
          created_at: string
          created_by: string | null
          email: string | null
          id: string
          message: string | null
          opened_tenant_id: string | null
          partner_id: string | null
          phone: string | null
          plan_key: string | null
          privacy_notice_version: string | null
          shop_name: string
          status: string
          tenant_id: string | null
          topic: string | null
          updated_at: string
        }
        Insert: {
          assigned_to?: string | null
          branch_count?: number | null
          consented_at?: string
          contact_name: string
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          message?: string | null
          opened_tenant_id?: string | null
          partner_id?: string | null
          phone?: string | null
          plan_key?: string | null
          privacy_notice_version?: string | null
          shop_name: string
          status?: string
          tenant_id?: string | null
          topic?: string | null
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          branch_count?: number | null
          consented_at?: string
          contact_name?: string
          created_at?: string
          created_by?: string | null
          email?: string | null
          id?: string
          message?: string | null
          opened_tenant_id?: string | null
          partner_id?: string | null
          phone?: string | null
          plan_key?: string | null
          privacy_notice_version?: string | null
          shop_name?: string
          status?: string
          tenant_id?: string | null
          topic?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_leads_opened_tenant_id_fkey"
            columns: ["opened_tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_leads_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_leads_plan_key_fkey"
            columns: ["plan_key"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "sales_leads_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      session_promo_codes: {
        Row: {
          bad_tries: number
          branch_id: string
          code: string | null
          entered_at: string
          session_id: string
          tenant_id: string
        }
        Insert: {
          bad_tries?: number
          branch_id: string
          code?: string | null
          entered_at?: string
          session_id: string
          tenant_id: string
        }
        Update: {
          bad_tries?: number
          branch_id?: string
          code?: string | null
          entered_at?: string
          session_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_promo_codes_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "session_promo_codes_session_id_tenant_id_fkey"
            columns: ["session_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "table_sessions"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      session_qr_codes: {
        Row: {
          branch_id: string
          created_at: string
          session_id: string
          tenant_id: string
          token: string
        }
        Insert: {
          branch_id: string
          created_at?: string
          session_id: string
          tenant_id: string
          token?: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          session_id?: string
          tenant_id?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_qr_codes_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "session_qr_codes_session_id_tenant_id_fkey"
            columns: ["session_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "table_sessions"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      shop_drafts: {
        Row: {
          business_type: Database["public"]["Enums"]["business_type"] | null
          created_at: string
          first_branch_name: string
          name: string
          owner_email: string | null
          plan_key: string | null
          request_id: string
          slug: string | null
          updated_at: string
        }
        Insert: {
          business_type?: Database["public"]["Enums"]["business_type"] | null
          created_at?: string
          first_branch_name?: string
          name: string
          owner_email?: string | null
          plan_key?: string | null
          request_id: string
          slug?: string | null
          updated_at?: string
        }
        Update: {
          business_type?: Database["public"]["Enums"]["business_type"] | null
          created_at?: string
          first_branch_name?: string
          name?: string
          owner_email?: string | null
          plan_key?: string | null
          request_id?: string
          slug?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shop_drafts_plan_key_fkey"
            columns: ["plan_key"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "shop_drafts_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: true
            referencedRelation: "sales_leads"
            referencedColumns: ["id"]
          },
        ]
      }
      shop_templates: {
        Row: {
          branch_settings: Json
          buffet: Json | null
          business_type: Database["public"]["Enums"]["business_type"]
          categories: string[]
          description: string
          name: string
          sort: number
          stations: Json
        }
        Insert: {
          branch_settings?: Json
          buffet?: Json | null
          business_type: Database["public"]["Enums"]["business_type"]
          categories: string[]
          description: string
          name: string
          sort?: number
          stations: Json
        }
        Update: {
          branch_settings?: Json
          buffet?: Json | null
          business_type?: Database["public"]["Enums"]["business_type"]
          categories?: string[]
          description?: string
          name?: string
          sort?: number
          stations?: Json
        }
        Relationships: []
      }
      staff_alerts: {
        Row: {
          amount: number
          branch_id: string
          business_date: string
          checked_at: string | null
          checked_by: string | null
          id: string
          kind: string
          person: string
          tenant_id: string
          times: number
          updated_at: string
        }
        Insert: {
          amount: number
          branch_id: string
          business_date: string
          checked_at?: string | null
          checked_by?: string | null
          id?: string
          kind: string
          person: string
          tenant_id: string
          times: number
          updated_at?: string
        }
        Update: {
          amount?: number
          branch_id?: string
          business_date?: string
          checked_at?: string | null
          checked_by?: string | null
          id?: string
          kind?: string
          person?: string
          tenant_id?: string
          times?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_alerts_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      staff_pins: {
        Row: {
          branch_id: string
          created_by: string | null
          failed_attempts: number
          locked_until: string | null
          pin_hash: string
          tenant_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          branch_id: string
          created_by?: string | null
          failed_attempts?: number
          locked_until?: string | null
          pin_hash: string
          tenant_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          branch_id?: string
          created_by?: string | null
          failed_attempts?: number
          locked_until?: string | null
          pin_hash?: string
          tenant_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_pins_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      staff_shifts: {
        Row: {
          branch_id: string
          break_minutes: number
          created_by: string | null
          ends_at: string
          id: string
          note: string
          starts_at: string
          tenant_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          branch_id: string
          break_minutes?: number
          created_by?: string | null
          ends_at: string
          id?: string
          note?: string
          starts_at: string
          tenant_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          branch_id?: string
          break_minutes?: number
          created_by?: string | null
          ends_at?: string
          id?: string
          note?: string
          starts_at?: string
          tenant_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_shifts_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      staff_time_entries: {
        Row: {
          branch_id: string
          break_minutes: number
          clock_in: string
          clock_out: string | null
          created_at: string
          device_id: string | null
          edit_reason: string | null
          edited_at: string | null
          edited_by: string | null
          id: string
          missed_out: boolean
          shift_id: string | null
          tenant_id: string
          user_id: string
          voided_at: string | null
        }
        Insert: {
          branch_id: string
          break_minutes?: number
          clock_in?: string
          clock_out?: string | null
          created_at?: string
          device_id?: string | null
          edit_reason?: string | null
          edited_at?: string | null
          edited_by?: string | null
          id?: string
          missed_out?: boolean
          shift_id?: string | null
          tenant_id: string
          user_id: string
          voided_at?: string | null
        }
        Update: {
          branch_id?: string
          break_minutes?: number
          clock_in?: string
          clock_out?: string | null
          created_at?: string
          device_id?: string | null
          edit_reason?: string | null
          edited_at?: string | null
          edited_by?: string | null
          id?: string
          missed_out?: boolean
          shift_id?: string | null
          tenant_id?: string
          user_id?: string
          voided_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "staff_time_entries_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "staff_time_entries_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "pos_devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_time_entries_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "staff_shifts"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_transfer_requests: {
        Row: {
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          ends_on: string | null
          from_branch_id: string
          id: string
          kind: Database["public"]["Enums"]["assignment_kind"]
          note: string | null
          requested_at: string
          requested_by: string
          role_key: string
          starts_on: string | null
          status: Database["public"]["Enums"]["transfer_status"]
          tenant_id: string
          to_branch_id: string
          user_id: string
        }
        Insert: {
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          ends_on?: string | null
          from_branch_id: string
          id?: string
          kind?: Database["public"]["Enums"]["assignment_kind"]
          note?: string | null
          requested_at?: string
          requested_by?: string
          role_key: string
          starts_on?: string | null
          status?: Database["public"]["Enums"]["transfer_status"]
          tenant_id: string
          to_branch_id: string
          user_id: string
        }
        Update: {
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          ends_on?: string | null
          from_branch_id?: string
          id?: string
          kind?: Database["public"]["Enums"]["assignment_kind"]
          note?: string | null
          requested_at?: string
          requested_by?: string
          role_key?: string
          starts_on?: string | null
          status?: Database["public"]["Enums"]["transfer_status"]
          tenant_id?: string
          to_branch_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_transfer_requests_from_branch_id_tenant_id_fkey"
            columns: ["from_branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "staff_transfer_requests_role_key_fkey"
            columns: ["role_key"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "staff_transfer_requests_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_transfer_requests_to_branch_id_tenant_id_fkey"
            columns: ["to_branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      staff_wages: {
        Row: {
          branch_id: string
          created_at: string
          created_by: string | null
          effective_from: string
          id: string
          kind: string
          rate: number
          tenant_id: string
          user_id: string
        }
        Insert: {
          branch_id: string
          created_at?: string
          created_by?: string | null
          effective_from: string
          id?: string
          kind: string
          rate: number
          tenant_id: string
          user_id: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          created_by?: string | null
          effective_from?: string
          id?: string
          kind?: string
          rate?: number
          tenant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_wages_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      stock_moves: {
        Row: {
          at: string
          branch_id: string
          by_user: string | null
          change: number
          cost: number | null
          id: string
          ingredient_id: string
          kind: string
          note: string | null
          on_hand: number
          order_item_id: string | null
          tenant_id: string
        }
        Insert: {
          at?: string
          branch_id: string
          by_user?: string | null
          change: number
          cost?: number | null
          id?: string
          ingredient_id: string
          kind: string
          note?: string | null
          on_hand: number
          order_item_id?: string | null
          tenant_id: string
        }
        Update: {
          at?: string
          branch_id?: string
          by_user?: string | null
          change?: number
          cost?: number | null
          id?: string
          ingredient_id?: string
          kind?: string
          note?: string | null
          on_hand?: number
          order_item_id?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_moves_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "stock_moves_ingredient_id_tenant_id_fkey"
            columns: ["ingredient_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "ingredients"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "stock_moves_order_item_id_tenant_id_fkey"
            columns: ["order_item_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "order_items"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      subscription_cards: {
        Row: {
          auto_renew: boolean
          brand: string
          customer_id: string
          last_digits: string
          tenant_id: string
          updated_at: string
        }
        Insert: {
          auto_renew?: boolean
          brand: string
          customer_id: string
          last_digits: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          auto_renew?: boolean
          brand?: string
          customer_id?: string
          last_digits?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscription_cards_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription_payments: {
        Row: {
          amount: number
          automatic: boolean
          branches: number | null
          charge_id: string | null
          created_at: string
          created_by: string | null
          cycle: string
          failure_code: string | null
          id: string
          method: string
          period_end: string | null
          period_start: string | null
          plan_key: string
          settled_at: string | null
          status: string
          tenant_id: string
        }
        Insert: {
          amount: number
          automatic?: boolean
          branches?: number | null
          charge_id?: string | null
          created_at?: string
          created_by?: string | null
          cycle?: string
          failure_code?: string | null
          id?: string
          method: string
          period_end?: string | null
          period_start?: string | null
          plan_key: string
          settled_at?: string | null
          status?: string
          tenant_id: string
        }
        Update: {
          amount?: number
          automatic?: boolean
          branches?: number | null
          charge_id?: string | null
          created_at?: string
          created_by?: string | null
          cycle?: string
          failure_code?: string | null
          id?: string
          method?: string
          period_end?: string | null
          period_start?: string | null
          plan_key?: string
          settled_at?: string | null
          status?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscription_payments_plan_key_fkey"
            columns: ["plan_key"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "subscription_payments_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      support_access_requests: {
        Row: {
          created_at: string
          days: number
          decided_at: string | null
          decided_by: string | null
          grant_id: string | null
          id: string
          reason: string
          role_key: string
          status: string
          tenant_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          days: number
          decided_at?: string | null
          decided_by?: string | null
          grant_id?: string | null
          id?: string
          reason: string
          role_key: string
          status?: string
          tenant_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          days?: number
          decided_at?: string | null
          decided_by?: string | null
          grant_id?: string | null
          id?: string
          reason?: string
          role_key?: string
          status?: string
          tenant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_access_requests_grant_id_fkey"
            columns: ["grant_id"]
            isOneToOne: false
            referencedRelation: "support_grants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_access_requests_role_key_fkey"
            columns: ["role_key"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "support_access_requests_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      support_grants: {
        Row: {
          created_at: string
          expires_at: string
          granted_by: string | null
          id: string
          invitation_id: string | null
          reason: string
          renewed_from: string | null
          revoked_at: string | null
          revoked_by: string | null
          role_key: string
          starts_at: string
          tenant_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          expires_at: string
          granted_by?: string | null
          id?: string
          invitation_id?: string | null
          reason: string
          renewed_from?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          role_key: string
          starts_at?: string
          tenant_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          granted_by?: string | null
          id?: string
          invitation_id?: string | null
          reason?: string
          renewed_from?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          role_key?: string
          starts_at?: string
          tenant_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_grants_invitation_id_fkey"
            columns: ["invitation_id"]
            isOneToOne: false
            referencedRelation: "tenant_invitations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_grants_renewed_from_fkey"
            columns: ["renewed_from"]
            isOneToOne: false
            referencedRelation: "support_grants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_grants_role_key_fkey"
            columns: ["role_key"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "support_grants_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      system_notices: {
        Row: {
          created_by: string | null
          detail: string
          id: string
          resolved_at: string | null
          severity: string
          started_at: string
          title: string
          updated_at: string
        }
        Insert: {
          created_by?: string | null
          detail?: string
          id?: string
          resolved_at?: string | null
          severity: string
          started_at?: string
          title: string
          updated_at?: string
        }
        Update: {
          created_by?: string | null
          detail?: string
          id?: string
          resolved_at?: string | null
          severity?: string
          started_at?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      table_session_tables: {
        Row: {
          session_id: string
          table_id: string
          tenant_id: string
        }
        Insert: {
          session_id: string
          table_id: string
          tenant_id: string
        }
        Update: {
          session_id?: string
          table_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "table_session_tables_session_id_tenant_id_fkey"
            columns: ["session_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "table_sessions"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "table_session_tables_table_id_tenant_id_fkey"
            columns: ["table_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "dining_tables"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      table_sessions: {
        Row: {
          branch_id: string
          buffet_package_id: string | null
          closed_at: string | null
          due_at: string | null
          guests_adult: number
          guests_child: number
          id: string
          label: string
          leftover_grams: number | null
          opened_at: string
          opened_by: string | null
          status: Database["public"]["Enums"]["session_status"]
          tenant_id: string
        }
        Insert: {
          branch_id: string
          buffet_package_id?: string | null
          closed_at?: string | null
          due_at?: string | null
          guests_adult?: number
          guests_child?: number
          id?: string
          label: string
          leftover_grams?: number | null
          opened_at?: string
          opened_by?: string | null
          status?: Database["public"]["Enums"]["session_status"]
          tenant_id: string
        }
        Update: {
          branch_id?: string
          buffet_package_id?: string | null
          closed_at?: string | null
          due_at?: string | null
          guests_adult?: number
          guests_child?: number
          id?: string
          label?: string
          leftover_grams?: number | null
          opened_at?: string
          opened_by?: string | null
          status?: Database["public"]["Enums"]["session_status"]
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "table_sessions_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "table_sessions_buffet_package_id_tenant_id_fkey"
            columns: ["buffet_package_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "buffet_packages"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      tax_invoice_counters: {
        Row: {
          branch_id: string
          last: number
          period: string
          tenant_id: string
        }
        Insert: {
          branch_id: string
          last?: number
          period: string
          tenant_id: string
        }
        Update: {
          branch_id?: string
          last?: number
          period?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tax_invoice_counters_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      tax_invoices: {
        Row: {
          bill_id: string
          branch_id: string
          buyer: Json
          discount: number
          id: string
          issued_at: string
          issued_by: string | null
          number: string
          seller: Json
          service_charge: number
          subtotal: number
          tenant_id: string
          total: number
          vat: number
          vat_mode: string
          vat_rate: number | null
        }
        Insert: {
          bill_id: string
          branch_id: string
          buyer: Json
          discount: number
          id?: string
          issued_at?: string
          issued_by?: string | null
          number: string
          seller: Json
          service_charge: number
          subtotal: number
          tenant_id: string
          total: number
          vat: number
          vat_mode: string
          vat_rate?: number | null
        }
        Update: {
          bill_id?: string
          branch_id?: string
          buyer?: Json
          discount?: number
          id?: string
          issued_at?: string
          issued_by?: string | null
          number?: string
          seller?: Json
          service_charge?: number
          subtotal?: number
          tenant_id?: string
          total?: number
          vat?: number
          vat_mode?: string
          vat_rate?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "tax_invoices_bill_id_tenant_id_fkey"
            columns: ["bill_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "bills"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "tax_invoices_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      tenant_invitations: {
        Row: {
          accepted_at: string | null
          accepted_by: string | null
          branch_id: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          role_key: string
          setup_user_id: string | null
          tenant_id: string
          token: string
        }
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          branch_id?: string | null
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          role_key: string
          setup_user_id?: string | null
          tenant_id: string
          token?: string
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          branch_id?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          role_key?: string
          setup_user_id?: string | null
          tenant_id?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_invitations_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "tenant_invitations_role_key_fkey"
            columns: ["role_key"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "tenant_invitations_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_terms: {
        Row: {
          agreed_at: string
          branch_quota: number
          cycle: string
          deal_features: Json
          deal_monthly: number | null
          deal_note: string | null
          deal_yearly: number | null
          features: Json
          min_branches: number
          monthly_price: number | null
          per_branch: boolean
          plan_key: string
          tenant_id: string
          yearly_price: number | null
        }
        Insert: {
          agreed_at?: string
          branch_quota: number
          cycle?: string
          deal_features?: Json
          deal_monthly?: number | null
          deal_note?: string | null
          deal_yearly?: number | null
          features?: Json
          min_branches?: number
          monthly_price?: number | null
          per_branch?: boolean
          plan_key: string
          tenant_id: string
          yearly_price?: number | null
        }
        Update: {
          agreed_at?: string
          branch_quota?: number
          cycle?: string
          deal_features?: Json
          deal_monthly?: number | null
          deal_note?: string | null
          deal_yearly?: number | null
          features?: Json
          min_branches?: number
          monthly_price?: number | null
          per_branch?: boolean
          plan_key?: string
          tenant_id?: string
          yearly_price?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "tenant_terms_plan_key_fkey"
            columns: ["plan_key"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "tenant_terms_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: true
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      tenants: {
        Row: {
          branch_quota_override: number | null
          business_type: Database["public"]["Enums"]["business_type"]
          cover_path: string | null
          created_at: string
          id: string
          legal_name: string | null
          line_login_channel_id: string | null
          logo_path: string | null
          managed_by: Database["public"]["Enums"]["tenant_manager"]
          name: string
          opened_at: string | null
          opened_by: string | null
          owner_user_id: string | null
          paid_until: string | null
          plan_key: string
          self_signup: boolean
          slug: string
          sold_by_partner_id: string | null
          status: Database["public"]["Enums"]["tenant_status"]
          tax_id: string | null
          tax_info_at: string | null
          theme: Json
          trial_ends_at: string | null
          updated_at: string
          vat_registered: boolean
        }
        Insert: {
          branch_quota_override?: number | null
          business_type?: Database["public"]["Enums"]["business_type"]
          cover_path?: string | null
          created_at?: string
          id?: string
          legal_name?: string | null
          line_login_channel_id?: string | null
          logo_path?: string | null
          managed_by?: Database["public"]["Enums"]["tenant_manager"]
          name: string
          opened_at?: string | null
          opened_by?: string | null
          owner_user_id?: string | null
          paid_until?: string | null
          plan_key: string
          self_signup?: boolean
          slug: string
          sold_by_partner_id?: string | null
          status?: Database["public"]["Enums"]["tenant_status"]
          tax_id?: string | null
          tax_info_at?: string | null
          theme?: Json
          trial_ends_at?: string | null
          updated_at?: string
          vat_registered?: boolean
        }
        Update: {
          branch_quota_override?: number | null
          business_type?: Database["public"]["Enums"]["business_type"]
          cover_path?: string | null
          created_at?: string
          id?: string
          legal_name?: string | null
          line_login_channel_id?: string | null
          logo_path?: string | null
          managed_by?: Database["public"]["Enums"]["tenant_manager"]
          name?: string
          opened_at?: string | null
          opened_by?: string | null
          owner_user_id?: string | null
          paid_until?: string | null
          plan_key?: string
          self_signup?: boolean
          slug?: string
          sold_by_partner_id?: string | null
          status?: Database["public"]["Enums"]["tenant_status"]
          tax_id?: string | null
          tax_info_at?: string | null
          theme?: Json
          trial_ends_at?: string | null
          updated_at?: string
          vat_registered?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "tenants_plan_key_fkey"
            columns: ["plan_key"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "tenants_sold_by_partner_id_fkey"
            columns: ["sold_by_partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
        ]
      }
      webhook_deliveries: {
        Row: {
          attempts: number
          created_at: string
          endpoint_id: string
          error: string | null
          event: string
          http_status: number | null
          id: string
          next_at: string
          sent_at: string | null
          status: string
          subject_id: string | null
          taken_at: string | null
          tenant_id: string
        }
        Insert: {
          attempts?: number
          created_at?: string
          endpoint_id: string
          error?: string | null
          event: string
          http_status?: number | null
          id?: string
          next_at?: string
          sent_at?: string | null
          status?: string
          subject_id?: string | null
          taken_at?: string | null
          tenant_id: string
        }
        Update: {
          attempts?: number
          created_at?: string
          endpoint_id?: string
          error?: string | null
          event?: string
          http_status?: number | null
          id?: string
          next_at?: string
          sent_at?: string | null
          status?: string
          subject_id?: string | null
          taken_at?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "webhook_deliveries_endpoint_id_tenant_id_fkey"
            columns: ["endpoint_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "webhook_endpoints"
            referencedColumns: ["id", "tenant_id"]
          },
        ]
      }
      webhook_endpoints: {
        Row: {
          active: boolean
          branch_id: string | null
          created_at: string
          created_by: string | null
          events: string[]
          id: string
          secret_id: string
          tenant_id: string
          url: string
        }
        Insert: {
          active?: boolean
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          events: string[]
          id?: string
          secret_id: string
          tenant_id: string
          url: string
        }
        Update: {
          active?: boolean
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          events?: string[]
          id?: string
          secret_id?: string
          tenant_id?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "webhook_endpoints_branch_id_tenant_id_fkey"
            columns: ["branch_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "webhook_endpoints_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      branch_menu: {
        Row: {
          attributes: Json | null
          available: boolean | null
          branch_id: string | null
          category_id: string | null
          delivery_price: number | null
          description: string | null
          image_path: string | null
          image_url: string | null
          menu_item_id: string | null
          name: string | null
          price: number | null
          sale_times: Json | null
          sold_out: boolean | null
          sold_out_on: string | null
          sort: number | null
          station_key: string | null
          takeaway_price: number | null
          tenant_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "menu_items_category_id_tenant_id_fkey"
            columns: ["category_id", "tenant_id"]
            isOneToOne: false
            referencedRelation: "menu_categories"
            referencedColumns: ["id", "tenant_id"]
          },
          {
            foreignKeyName: "menu_items_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      accept_invitation: {
        Args: { p_setup_consent?: boolean; p_token: string }
        Returns: Json
      }
      accept_partner_invitation: { Args: { p_token: string }; Returns: string }
      accounting_month: {
        Args: { p_branch: string; p_month: string }
        Returns: Json
      }
      acknowledge_print_jobs: { Args: { p_jobs: string[] }; Returns: number }
      add_partner_member: {
        Args: { p_email: string; p_partner: string }
        Returns: string
      }
      add_pin_staff: {
        Args: {
          p_branch: string
          p_pin: string
          p_role_key: string
          p_user: string
        }
        Returns: undefined
      }
      add_promo_code: {
        Args: { p_code: string; p_max_uses?: number; p_promotion: string }
        Returns: string
      }
      add_table_to_session: {
        Args: { p_session: string; p_table_id: string }
        Returns: undefined
      }
      adjust_points: {
        Args: { p_customer: string; p_delta: number; p_note: string }
        Returns: number
      }
      admin_plans: { Args: never; Returns: Json }
      admin_shop_terms: { Args: { p_tenant: string }; Returns: Json }
      ai_changes_of: { Args: { p_tenant: string }; Returns: Json }
      allow_ai_app: {
        Args: {
          p_branch: string
          p_challenge: string
          p_client_id: string
          p_client_name: string
          p_code_hash: string
          p_redirect_uri: string
          p_scopes: string[]
          p_tenant: string
        }
        Returns: string
      }
      api_bills: {
        Args: {
          p_after_at: string
          p_after_id: string
          p_branch: string
          p_hash: string
          p_limit: number
          p_since: string
          p_until: string
        }
        Returns: Json
      }
      api_dish_costs: { Args: { p_hash: string }; Returns: Json }
      api_dishes: {
        Args: { p_branch: string; p_from: string; p_hash: string; p_to: string }
        Returns: Json
      }
      api_market: { Args: { p_hash: string }; Returns: Json }
      api_menu: { Args: { p_hash: string }; Returns: Json }
      api_promotions: { Args: { p_hash: string }; Returns: Json }
      api_returning: {
        Args: { p_branch: string; p_hash: string }
        Returns: Json
      }
      api_sales: {
        Args: { p_branch: string; p_from: string; p_hash: string; p_to: string }
        Returns: Json
      }
      api_setup: { Args: { p_hash: string }; Returns: Json }
      api_shop: { Args: { p_hash: string }; Returns: Json }
      api_visits: {
        Args: { p_branch: string; p_from: string; p_hash: string; p_to: string }
        Returns: Json
      }
      apply_ai_change: {
        Args: { p_change: string; p_hash: string }
        Returns: Json
      }
      apply_discount_preset: {
        Args: { p_bill: string; p_preset: string }
        Returns: undefined
      }
      apply_promo_code: {
        Args: { p_bill: string; p_code: string }
        Returns: Json
      }
      approve_import: {
        Args: { p_checked_at: string; p_import: string; p_members?: boolean }
        Returns: undefined
      }
      approve_migration_run: {
        Args: { p_members?: boolean; p_run: string }
        Returns: undefined
      }
      archive_modifier_group: { Args: { p_group: string }; Returns: undefined }
      ask_import_approval: { Args: { p_import: string }; Returns: undefined }
      ask_support_access: {
        Args: {
          p_days: number
          p_reason: string
          p_role_key: string
          p_tenant: string
        }
        Returns: string
      }
      attach_subscription_charge: {
        Args: { p_charge: string; p_payment: string }
        Returns: undefined
      }
      begin_import_step: {
        Args: { p_entity?: string; p_import: string; p_step: string }
        Returns: Json
      }
      bill_feedback_link: { Args: { p_bill: string }; Returns: string }
      book_table_online: {
        Args: {
          p_area?: string
          p_branch: string
          p_name: string
          p_note?: string
          p_party: number
          p_phone: string
          p_privacy_notice_version: string
          p_starts_at: string
        }
        Returns: Json
      }
      booking_availability: {
        Args: { p_branch: string; p_date: string; p_party: number }
        Returns: Json
      }
      branch_admin_overview: { Args: { p_tenant: string }; Returns: Json }
      branch_connection_status: { Args: { p_branch: string }; Returns: Json }
      branch_day_bills: {
        Args: { p_branch: string; p_date?: string }
        Returns: Json
      }
      branch_feedback: {
        Args: { p_branch: string; p_from: string; p_to: string }
        Returns: Json
      }
      branch_floor: { Args: { p_branch: string }; Returns: Json }
      branch_labour: {
        Args: { p_branch: string; p_from: string; p_to: string }
        Returns: Json
      }
      branch_offline_payments: { Args: { p_branch: string }; Returns: Json }
      branch_pickup: { Args: { p_branch: string }; Returns: Json }
      branch_pos_access: { Args: { p_branch: string }; Returns: Json }
      branch_preorders: { Args: { p_branch: string }; Returns: Json }
      branch_printing: { Args: { p_branch: string }; Returns: Json }
      branch_prints_tickets: { Args: { p_branch: string }; Returns: boolean }
      branch_receipt_printer: { Args: { p_branch: string }; Returns: Json }
      branch_shift_week: {
        Args: { p_branch: string; p_week: string }
        Returns: Json
      }
      branch_today: { Args: { p_branch: string }; Returns: Json }
      branch_watch: { Args: { p_branch: string }; Returns: Json }
      brand_overview: {
        Args: { p_days?: number; p_tenant: string }
        Returns: Json
      }
      bridge_claim_jobs: {
        Args: { p_limit?: number; p_token: string }
        Returns: Json
      }
      bridge_finish_job: {
        Args: {
          p_error?: string
          p_job: string
          p_ok: boolean
          p_token: string
        }
        Returns: undefined
      }
      bridge_nudge_channel: { Args: { p_token: string }; Returns: string }
      bulk_edit_menu: {
        Args: { p_items: Json; p_set?: Json; p_tenant: string }
        Returns: number
      }
      can_manage_promotions: { Args: { p_tenant: string }; Returns: boolean }
      cancel_partner_receipt: {
        Args: { p_reason: string; p_receipt: string }
        Returns: undefined
      }
      cancel_preorder_by_token: { Args: { p_token: string }; Returns: Json }
      cancel_reservation_by_token: { Args: { p_token: string }; Returns: Json }
      cancel_staff_transfer: { Args: { p_request: string }; Returns: undefined }
      change_staff_role: {
        Args: { p_assignment: string; p_branch?: string; p_role_key: string }
        Returns: string
      }
      check_staff_alert: { Args: { p_alert: string }; Returns: undefined }
      close_cash_drawer: {
        Args: {
          p_branch: string
          p_counted: number
          p_denominations?: Json
          p_note?: string
        }
        Returns: string
      }
      close_day: {
        Args: {
          p_branch: string
          p_business_date?: string
          p_counted?: number
          p_denominations?: Json
          p_note?: string
        }
        Returns: string
      }
      close_import: { Args: { p_import: string }; Returns: Json }
      close_table_session: { Args: { p_session: string }; Returns: undefined }
      confirm_member_email: { Args: { p_hash: string }; Returns: boolean }
      confirm_payment: {
        Args: { p_accept: boolean; p_payment: string }
        Returns: Json
      }
      connected_ai_apps: { Args: { p_tenant: string }; Returns: Json }
      connections: { Args: { p_tenant: string }; Returns: Json }
      copy_shift_week: {
        Args: { p_branch: string; p_week: string }
        Returns: number
      }
      create_api_key: {
        Args: {
          p_branch: string
          p_name: string
          p_tail: string
          p_tenant: string
          p_token_hash: string
        }
        Returns: string
      }
      create_branch: {
        Args: {
          p_address?: string
          p_code?: string
          p_name: string
          p_tenant: string
        }
        Returns: Json
      }
      create_floor_area: {
        Args: {
          p_branch: string
          p_height: number
          p_name: string
          p_width: number
        }
        Returns: Json
      }
      create_migration_run: {
        Args: { p_file_hash: string; p_source: string; p_tenant: string }
        Returns: string
      }
      create_partner: { Args: { p_name: string }; Returns: string }
      create_print_bridge: {
        Args: { p_branch: string; p_name: string; p_token_hash: string }
        Returns: string
      }
      create_reservation: {
        Args: {
          p_branch: string
          p_minutes?: number
          p_name: string
          p_note?: string
          p_party: number
          p_phone: string
          p_starts_at: string
          p_table_ids?: string[]
        }
        Returns: string
      }
      create_tenant: {
        Args: {
          p_business_type?: Database["public"]["Enums"]["business_type"]
          p_first_branch_name?: string
          p_name: string
          p_owner_email: string
          p_partner_id?: string
          p_plan_key: string
          p_slug: string
        }
        Returns: Json
      }
      create_tenant_from_request: {
        Args: {
          p_business_type: Database["public"]["Enums"]["business_type"]
          p_first_branch_name: string
          p_name: string
          p_owner_email: string
          p_partner_id?: string
          p_plan_key: string
          p_request: string
          p_slug: string
        }
        Returns: Json
      }
      create_webhook: {
        Args: {
          p_branch: string
          p_events: string[]
          p_secret: string
          p_tenant: string
          p_url: string
        }
        Returns: string
      }
      customer_view_member: { Args: { p_branch: string }; Returns: Json }
      customer_view_table: {
        Args: { p_branch: string; p_part: string; p_table: string }
        Returns: Json
      }
      day_close_history: {
        Args: { p_branch: string; p_limit?: number }
        Returns: Json
      }
      day_close_status: { Args: { p_branch: string }; Returns: Json }
      decide_ai_change: {
        Args: { p_change: string; p_do: string }
        Returns: Json
      }
      decide_preorder: {
        Args: { p_action: string; p_preorder: string; p_reason?: string }
        Returns: string
      }
      decide_qr_order: {
        Args: { p_accept: boolean; p_reason?: string; p_request: string }
        Returns: string
      }
      decide_staff_transfer: {
        Args: { p_approve: boolean; p_note?: string; p_request: string }
        Returns: undefined
      }
      decide_support_request: {
        Args: { p_approve: boolean; p_days?: number; p_request: string }
        Returns: string
      }
      decide_transfer: {
        Args: { p_approve: boolean; p_request: string }
        Returns: undefined
      }
      delete_delivery_statement: {
        Args: { p_statement: string }
        Returns: undefined
      }
      delete_floor_area: { Args: { p_area: string }; Returns: Json }
      delete_staff_shift: {
        Args: { p_branch: string; p_id: string }
        Returns: undefined
      }
      delete_webhook: { Args: { p_endpoint: string }; Returns: undefined }
      delivery_check: {
        Args: { p_branch: string; p_from: string; p_to: string }
        Returns: Json
      }
      delivery_report: {
        Args: { p_branch: string; p_from: string; p_to: string }
        Returns: Json
      }
      disconnect_ai_app: { Args: { p_app: string }; Returns: undefined }
      drop_import_step: { Args: { p_import: string }; Returns: undefined }
      due_subscription_renewals: { Args: { p_limit?: number }; Returns: Json }
      edit_history: {
        Args: {
          p_before?: number
          p_branch?: string
          p_events?: string[]
          p_from: string
          p_person?: string
          p_size?: number
          p_tenant: string
          p_to: string
        }
        Returns: Json
      }
      edit_history_summary: {
        Args: {
          p_branch?: string
          p_from: string
          p_person?: string
          p_tenant: string
          p_to: string
        }
        Returns: Json
      }
      email_link_shop: { Args: { p_hash: string }; Returns: string }
      email_post_recipients: { Args: { p_sends: string[] }; Returns: Json }
      email_post_status: {
        Args: { p_post: string; p_segment?: Json }
        Returns: Json
      }
      erase_member: { Args: { p_customer: string }; Returns: Json }
      exchange_ai_code: {
        Args: {
          p_access_hash: string
          p_challenge: string
          p_client_id: string
          p_code_hash: string
          p_redirect_uri: string
          p_refresh_hash: string
        }
        Returns: string[]
      }
      expire_imports: { Args: never; Returns: string[] }
      export_member: { Args: { p_customer: string }; Returns: Json }
      feedback_page: { Args: { p_token: string }; Returns: Json }
      finish_email_post: { Args: { p_results: Json }; Returns: undefined }
      finish_line_coupons: { Args: { p_results: Json }; Returns: undefined }
      finish_line_post: { Args: { p_results: Json }; Returns: undefined }
      finish_line_reports: { Args: { p_results: Json }; Returns: undefined }
      finish_webhooks: { Args: { p_results: Json }; Returns: undefined }
      grant_support_access: {
        Args: {
          p_expires_at: string
          p_reason: string
          p_role_key: string
          p_tenant: string
          p_user: string
        }
        Returns: string
      }
      has_branch_permission: {
        Args: { p_branch: string; p_perm: string }
        Returns: boolean
      }
      health_check: { Args: never; Returns: boolean }
      import_delivery_statement: {
        Args: {
          p_app: string
          p_branch: string
          p_columns: Json
          p_file_hash: string
          p_file_name: string
          p_id: string
          p_lines: Json
        }
        Returns: string
      }
      import_samples: { Args: { p_import: string }; Returns: Json }
      ingredient_book: { Args: { p_tenant: string }; Returns: Json }
      invitation_preview: { Args: { p_token: string }; Returns: Json }
      invite_partner_member: {
        Args: { p_email: string; p_partner: string }
        Returns: Json
      }
      invite_staff: {
        Args: {
          p_branch?: string
          p_email: string
          p_role_key: string
          p_tenant: string
        }
        Returns: Json
      }
      issue_coupons: {
        Args: { p_count: number; p_customers?: string[]; p_promotion: string }
        Returns: string[]
      }
      issue_credit_note: {
        Args: {
          p_amount: number
          p_bill: string
          p_id: string
          p_reason: string
          p_refund_method: Database["public"]["Enums"]["payment_method"]
        }
        Returns: Json
      }
      issue_tax_invoice: {
        Args: { p_bill: string; p_buyer: Json }
        Returns: Json
      }
      leave_feedback: {
        Args: { p_comment?: string; p_score: number; p_token: string }
        Returns: undefined
      }
      liff_shop: { Args: { p_tenant: string }; Returns: Json }
      line_attach_booking: {
        Args: { p_line_user_id: string; p_tenant: string; p_token: string }
        Returns: undefined
      }
      line_bot_secret: { Args: { p_tenant: string }; Returns: string }
      line_cancel_booking: {
        Args: { p_booking: string; p_line_user_id: string; p_tenant: string }
        Returns: undefined
      }
      line_chat_answering: {
        Args: { p_line_id: string; p_tenant: string }
        Returns: Json
      }
      line_chat_left: {
        Args: { p_line_id: string; p_tenant: string }
        Returns: undefined
      }
      line_claim_referral: {
        Args: { p_code: string; p_line_user_id: string; p_tenant: string }
        Returns: undefined
      }
      line_coupon_status: {
        Args: { p_promotion: string; p_segment?: Json }
        Returns: Json
      }
      line_email_news_off: {
        Args: { p_line_user_id: string; p_tenant: string }
        Returns: undefined
      }
      line_email_news_on: {
        Args: {
          p_confirm_hash: string
          p_line_user_id: string
          p_privacy_version: string
          p_tenant: string
        }
        Returns: Json
      }
      line_member_area: {
        Args: { p_line_user_id: string; p_tenant: string }
        Returns: Json
      }
      line_member_home: {
        Args: { p_line_user_id: string; p_tenant: string }
        Returns: Json
      }
      line_menu_changes: {
        Args: { p_customer?: string; p_limit?: number; p_tenant: string }
        Returns: Json
      }
      line_menu_linked: {
        Args: { p_customers: string[]; p_menu: string; p_tenant: string }
        Returns: undefined
      }
      line_message_token: { Args: { p_tenant: string }; Returns: string }
      line_post_status: {
        Args: { p_post: string; p_segment?: Json }
        Returns: Json
      }
      line_redeem_reward: {
        Args: {
          p_line_user_id: string
          p_request: string
          p_reward: string
          p_tenant: string
        }
        Returns: undefined
      }
      line_report_data: {
        Args: { p_chat: string; p_date?: string; p_day_close?: string }
        Returns: Json
      }
      line_save_code: {
        Args: { p_code: string; p_line_user_id: string; p_tenant: string }
        Returns: string
      }
      line_scan_code: {
        Args: { p_coupon?: string; p_line_user_id: string; p_tenant: string }
        Returns: Json
      }
      line_set_marketing: {
        Args: { p_line_user_id: string; p_on: boolean; p_tenant: string }
        Returns: undefined
      }
      line_set_phone: {
        Args: { p_line_user_id: string; p_phone: string; p_tenant: string }
        Returns: undefined
      }
      line_set_profile: {
        Args: {
          p_birthday: string
          p_email: string
          p_gender: string
          p_line_user_id: string
          p_privacy_version: string
          p_tenant: string
        }
        Returns: undefined
      }
      line_top_items: {
        Args: { p_chat: string; p_limit?: number }
        Returns: Json
      }
      link_line_chat: {
        Args: {
          p_code: string
          p_kind: string
          p_line_id: string
          p_tenant: string
        }
        Returns: Json
      }
      list_members: {
        Args: {
          p_birth_month?: number
          p_gender?: string
          p_marketing?: boolean
          p_page?: number
          p_search?: string
          p_size?: number
          p_tenant: string
          p_tier?: string
        }
        Returns: Json
      }
      loan_staff: {
        Args: {
          p_ends_at: string
          p_role_key: string
          p_to_branch: string
          p_user: string
        }
        Returns: string
      }
      mcp_shop: { Args: { p_hash: string }; Returns: Json }
      member_by_phone: {
        Args: {
          p_marketing?: boolean
          p_name?: string
          p_phone: string
          p_privacy_version?: string
          p_tenant: string
        }
        Returns: Json
      }
      member_coupons: { Args: { p_customer: string }; Returns: Json }
      member_overview: {
        Args: { p_days?: number; p_tenant: string }
        Returns: Json
      }
      member_referral_code: { Args: { p_customer: string }; Returns: string }
      member_tier: { Args: { p_customer: string }; Returns: Json }
      menu_profit: {
        Args: { p_branch: string; p_from: string; p_to: string }
        Returns: Json
      }
      merge_bills: {
        Args: { p_source: string; p_target: string }
        Returns: undefined
      }
      merge_table_sessions: {
        Args: { p_source: string; p_target: string }
        Returns: undefined
      }
      move_bill_lines: {
        Args: { p_bill: string; p_moves: Json }
        Returns: string
      }
      move_session_table: {
        Args: { p_from: string; p_session: string; p_to: string }
        Returns: undefined
      }
      my_access: {
        Args: never
        Returns: {
          branch_id: string
          branch_name: string
          permissions: string[]
          role_key: string
          tenant_id: string
          tenant_name: string
          via_grant_id: string
        }[]
      }
      my_setup_shops: {
        Args: never
        Returns: {
          access_request: string
          access_until: string
          business_type: Database["public"]["Enums"]["business_type"]
          can_reissue: boolean
          invitation_expires_at: string
          invitation_status: string
          invitation_token: string
          owner_email: string
          partner_name: string
          status: Database["public"]["Enums"]["tenant_status"]
          tenant_id: string
          tenant_name: string
        }[]
      }
      my_work: { Args: never; Returns: Json }
      offline_cash_snapshot: { Args: { p_branch: string }; Returns: Json }
      open_cash_drawer: {
        Args: { p_branch: string; p_float: number }
        Returns: string
      }
      open_import: {
        Args: { p_source: string; p_tenant: string }
        Returns: string
      }
      open_shop: { Args: { p_tenant: string }; Returns: Json }
      open_table_session: {
        Args: {
          p_branch: string
          p_buffet_package_id?: string
          p_guests_adult: number
          p_guests_child?: number
          p_table_ids: string[]
        }
        Returns: string
      }
      order_lines: {
        Args: {
          p_after_at?: string
          p_after_id?: string
          p_branch: string
          p_from: string
          p_to: string
        }
        Returns: Json
      }
      owner_imports: { Args: { p_tenant: string }; Returns: Json }
      partner_dashboard: { Args: never; Returns: Json }
      partner_detail: { Args: { p_partner: string }; Returns: Json }
      partner_income: {
        Args: { p_partner: string; p_tenant?: string }
        Returns: Json
      }
      partner_invitation_preview: { Args: { p_token: string }; Returns: Json }
      partner_list: { Args: never; Returns: Json }
      partner_payment_received: {
        Args: { p_due: string; p_fee?: number; p_tenant: string }
        Returns: string
      }
      partner_receipt_list: {
        Args: {
          p_page?: number
          p_partner: string
          p_size?: number
          p_tenant?: string
        }
        Returns: Json
      }
      party_delivery_app: { Args: { p_session: string }; Returns: string }
      pickup_action: {
        Args: { p_action: string; p_order: string }
        Returns: Json
      }
      pickup_display: { Args: { p_token: string }; Returns: Json }
      place_preorder: {
        Args: {
          p_address?: string
          p_at: string
          p_branch: string
          p_id: string
          p_items: Json
          p_mode: string
          p_name: string
          p_note?: string
          p_phone: string
          p_privacy_notice_version: string
        }
        Returns: Json
      }
      platform_attention: { Args: never; Returns: Json }
      platform_finance: { Args: never; Returns: Json }
      platform_overview: { Args: never; Returns: Json }
      pos_device_staff: {
        Args: { p_device: string; p_secret_hash: string }
        Returns: Json
      }
      pos_pin_check: {
        Args: {
          p_device: string
          p_pin: string
          p_secret_hash: string
          p_user: string
        }
        Returns: Json
      }
      preorder_by_token: { Args: { p_token: string }; Returns: Json }
      preorder_menu: { Args: { p_branch: string }; Returns: Json }
      prepare_session_bill: { Args: { p_session: string }; Returns: string }
      print_alerts: { Args: { p_branch: string }; Returns: Json }
      print_document: {
        Args: { p_bill: string; p_feedback?: boolean; p_text: string }
        Returns: string
      }
      print_session_qr: { Args: { p_session: string }; Returns: string }
      print_test_page: {
        Args: { p_branch: string; p_station?: string }
        Returns: string
      }
      print_z_report: {
        Args: { p_day_close: string; p_text: string }
        Returns: string
      }
      privacy_notice_info: { Args: { p_slug: string }; Returns: Json }
      promotion_report: {
        Args: { p_from: string; p_tenant: string; p_to: string }
        Returns: Json
      }
      propose_ai_change: {
        Args: { p_hash: string; p_input: Json; p_kind: string }
        Returns: Json
      }
      propose_shop_setup: {
        Args: { p_branch: string; p_hash: string; p_input: Json }
        Returns: Json
      }
      purge_feedback: { Args: never; Returns: number }
      purge_preorders: { Args: never; Returns: number }
      purge_reservations: { Args: never; Returns: number }
      purge_sales_leads: { Args: never; Returns: number }
      purge_staff_time: { Args: never; Returns: number }
      purge_webhook_deliveries: { Args: never; Returns: number }
      qr_menu: { Args: { p_token: string }; Returns: Json }
      qr_place_order: {
        Args: {
          p_customer_ref?: string
          p_items: Json
          p_note?: string
          p_order_id: string
          p_token: string
        }
        Returns: Json
      }
      qr_promo: { Args: { p_token: string }; Returns: Json }
      qr_session_orders: { Args: { p_token: string }; Returns: Json }
      qr_set_promo_code: {
        Args: { p_code: string; p_token: string }
        Returns: Json
      }
      qr_shop_unreachable: { Args: { p_token: string }; Returns: boolean }
      queue_daily_line_reports: { Args: never; Returns: number }
      queue_email_post: {
        Args: { p_post: string; p_segment?: Json }
        Returns: number
      }
      queue_line_coupons: {
        Args: { p_promotion: string; p_segment?: Json }
        Returns: number
      }
      queue_line_post: {
        Args: { p_post: string; p_segment?: Json }
        Returns: number
      }
      queue_line_test: { Args: { p_chat: string }; Returns: string }
      rate_limit_hit: {
        Args: {
          p_bucket: string
          p_key: string
          p_limit: number
          p_window_seconds?: number
        }
        Returns: number
      }
      recent_ai_changes: { Args: { p_hash: string }; Returns: Json }
      record_cash_movement: {
        Args: {
          p_amount: number
          p_branch: string
          p_id: string
          p_kind: string
          p_reason: string
        }
        Returns: string
      }
      record_payment: {
        Args: {
          p_amount: number
          p_bill: string
          p_id: string
          p_method: Database["public"]["Enums"]["payment_method"]
          p_received?: boolean
          p_reference?: string
        }
        Returns: Json
      }
      record_stock: {
        Args: {
          p_branch: string
          p_cost?: number
          p_id: string
          p_ingredient: string
          p_kind: string
          p_note?: string
          p_qty: number
        }
        Returns: number
      }
      redeem_points: {
        Args: { p_bill: string; p_points: number }
        Returns: undefined
      }
      refresh_ai_token: {
        Args: {
          p_access_hash: string
          p_client_id: string
          p_refresh_hash: string
          p_token_hash: string
        }
        Returns: string[]
      }
      register_pos_device: {
        Args: { p_branch: string; p_name: string; p_secret_hash: string }
        Returns: string
      }
      reissue_owner_invitation: {
        Args: { p_email?: string; p_tenant: string }
        Returns: Json
      }
      remove_line_chat: { Args: { p_chat: string }; Returns: undefined }
      remove_partner_member: {
        Args: { p_partner: string; p_user: string }
        Returns: undefined
      }
      remove_pin_staff: { Args: { p_user: string }; Returns: undefined }
      remove_promo: { Args: { p_bill: string }; Returns: undefined }
      remove_staff_role: { Args: { p_assignment: string }; Returns: undefined }
      remove_table_from_session: {
        Args: { p_session: string; p_table_id: string }
        Returns: undefined
      }
      rename_partner: {
        Args: { p_name: string; p_partner: string }
        Returns: undefined
      }
      renew_line_code: { Args: { p_chat: string }; Returns: undefined }
      renew_support_access: {
        Args: { p_days?: number; p_grant: string }
        Returns: string
      }
      reopen_session: { Args: { p_session: string }; Returns: undefined }
      reprint_print_job: {
        Args: { p_again?: boolean; p_job: string }
        Returns: string
      }
      request_detail: { Args: { p_request: string }; Returns: Json }
      request_list: {
        Args: {
          p_page?: number
          p_search?: string
          p_size?: number
          p_status?: string
        }
        Returns: Json
      }
      request_shop_contact: {
        Args: { p_message?: string; p_tenant: string; p_topic: string }
        Returns: string
      }
      request_staff_transfer: {
        Args: {
          p_ends_on?: string
          p_from_branch: string
          p_kind: Database["public"]["Enums"]["assignment_kind"]
          p_note?: string
          p_starts_on?: string
          p_to_branch: string
          p_user: string
        }
        Returns: string
      }
      reroute_print_job: {
        Args: { p_job: string; p_printer: string }
        Returns: string
      }
      resend_webhook: { Args: { p_delivery: string }; Returns: undefined }
      reservation_by_token: { Args: { p_token: string }; Returns: Json }
      reservation_free_tables: {
        Args: { p_branch: string; p_minutes?: number; p_starts_at: string }
        Returns: Json
      }
      reset_staff_pin: {
        Args: { p_pin: string; p_user: string }
        Returns: undefined
      }
      resolve_offline_payment: {
        Args: {
          p_action: string
          p_id: string
          p_note?: string
          p_shortfall?: string
        }
        Returns: Json
      }
      retire_dining_table: { Args: { p_table: string }; Returns: undefined }
      retry_line_coupons: { Args: { p_promotion: string }; Returns: number }
      revoke_api_key: { Args: { p_key: string }; Returns: undefined }
      revoke_partner_invitation: {
        Args: { p_invitation: string; p_partner: string }
        Returns: undefined
      }
      revoke_pos_device: { Args: { p_device: string }; Returns: undefined }
      revoke_print_bridge: { Args: { p_bridge: string }; Returns: undefined }
      revoke_staff_invitation: {
        Args: { p_invitation: string }
        Returns: undefined
      }
      revoke_support_access: { Args: { p_grant: string }; Returns: undefined }
      rotate_pickup_display: { Args: { p_branch: string }; Returns: Json }
      rotate_session_qr: { Args: { p_session: string }; Returns: string }
      rotate_table_qr: { Args: { p_table: string }; Returns: string }
      sales_history: {
        Args: { p_before: string; p_branch: string; p_days?: number }
        Returns: Json
      }
      save_buffet_package: {
        Args: { p_pkg: Json; p_tenant: string }
        Returns: string
      }
      save_contact_channels: {
        Args: {
          p_email: string
          p_line_url: string
          p_partner: string
          p_phone: string
        }
        Returns: undefined
      }
      save_email_links: { Args: { p_links: Json }; Returns: undefined }
      save_floor_area: {
        Args: {
          p_area: string
          p_area_data: Json
          p_elements: Json
          p_tables: Json
          p_version: number
        }
        Returns: Json
      }
      save_ingredient: {
        Args: {
          p_active?: boolean
          p_id: string
          p_name: string
          p_tenant: string
          p_unit: string
        }
        Returns: string
      }
      save_line_chat: {
        Args: {
          p_answers: boolean
          p_branches: string[]
          p_daily_at: string
          p_id: string
          p_label: string
          p_on_close: boolean
          p_show_cash: boolean
          p_show_sales: boolean
          p_tenant: string
        }
        Returns: string
      }
      save_line_secret: {
        Args: { p_secret: string; p_tenant: string }
        Returns: undefined
      }
      save_line_settings: {
        Args: { p_channel: string; p_liff: string; p_tenant: string }
        Returns: undefined
      }
      save_line_token: {
        Args: { p_tenant: string; p_token: string }
        Returns: undefined
      }
      save_menu_time: {
        Args: {
          p_categories: string[]
          p_days: number[]
          p_end: string
          p_id: string
          p_items: string[]
          p_name: string
          p_start: string
          p_tenant: string
        }
        Returns: string
      }
      save_modifier_group: {
        Args: { p_group: Json; p_tenant: string }
        Returns: string
      }
      save_plan: {
        Args: {
          p_branches: number
          p_features: Json
          p_key: string
          p_min_branches?: number
          p_monthly: number
          p_name: string
          p_per_branch?: boolean
          p_published: boolean
          p_yearly: number
        }
        Returns: Json
      }
      save_preorder_settings: {
        Args: { p_branch: string; p_settings: Json }
        Returns: undefined
      }
      save_recipe: { Args: { p_item: string; p_lines: Json }; Returns: string }
      save_reservation_settings: {
        Args: { p_branch: string; p_settings: Json }
        Returns: undefined
      }
      save_shop_draft: {
        Args: {
          p_business_type: Database["public"]["Enums"]["business_type"]
          p_first_branch_name: string
          p_name: string
          p_owner_email: string
          p_plan_key: string
          p_request: string
          p_slug: string
        }
        Returns: undefined
      }
      save_staff_shift: {
        Args: {
          p_branch: string
          p_break: number
          p_date: string
          p_end: string
          p_id: string
          p_note: string
          p_start: string
          p_user: string
        }
        Returns: string
      }
      save_subscription_card: {
        Args: {
          p_brand: string
          p_customer: string
          p_last: string
          p_tenant: string
        }
        Returns: undefined
      }
      save_system_notice: {
        Args: {
          p_detail: string
          p_id: string
          p_resolved: boolean
          p_severity: string
          p_title: string
        }
        Returns: string
      }
      save_time_entry: {
        Args: {
          p_branch: string
          p_break: number
          p_id: string
          p_in: string
          p_out: string
          p_reason: string
          p_user: string
        }
        Returns: string
      }
      scan_member_code: {
        Args: { p_bill: string; p_code: string }
        Returns: Json
      }
      seat_reservation: { Args: { p_id: string }; Returns: string }
      session_checkout: { Args: { p_session: string }; Returns: Json }
      session_offline_cash: { Args: { p_session: string }; Returns: Json }
      session_qr: { Args: { p_session: string }; Returns: Json }
      session_summary: { Args: { p_session: string }; Returns: Json }
      set_auto_renew: {
        Args: { p_on: boolean; p_tenant: string }
        Returns: undefined
      }
      set_bill_discount: {
        Args: { p_amount: number; p_bill: string; p_reason: string }
        Returns: undefined
      }
      set_bill_member: {
        Args: { p_bill: string; p_customer: string }
        Returns: undefined
      }
      set_branch_active: {
        Args: { p_active: boolean; p_branch: string }
        Returns: Json
      }
      set_branch_billing: {
        Args: { p_branch: string; p_settings: Json }
        Returns: Json
      }
      set_branch_payout: {
        Args: { p_branch: string; p_payment: Json }
        Returns: Json
      }
      set_branch_pickup: {
        Args: { p_branch: string; p_enabled: boolean }
        Returns: Json
      }
      set_branch_qr: {
        Args: { p_branch: string; p_settings: Json }
        Returns: Json
      }
      set_branch_watch: {
        Args: { p_branch: string; p_settings: Json }
        Returns: undefined
      }
      set_buffet_branch_price: {
        Args: { p_branch: string; p_package: string; p_prices: Json }
        Returns: undefined
      }
      set_delivery_apps: {
        Args: { p_branch: string; p_rates: Json }
        Returns: undefined
      }
      set_feedback: {
        Args: { p_branch: string; p_enabled: boolean }
        Returns: undefined
      }
      set_import_files: {
        Args: { p_files: Json; p_import: string }
        Returns: string[]
      }
      set_import_mapping: {
        Args: { p_import: string; p_mapping: Json }
        Returns: undefined
      }
      set_item_sold_out: {
        Args: { p_branch: string; p_item: string; p_state: string }
        Returns: string
      }
      set_leftover: {
        Args: { p_grams: number; p_session: string }
        Returns: string
      }
      set_market_sharing: {
        Args: { p_tenant: string; p_version: string }
        Returns: undefined
      }
      set_partner_active: {
        Args: { p_active: boolean; p_partner: string }
        Returns: undefined
      }
      set_partner_billing: {
        Args: {
          p_cycle: string
          p_due: string
          p_fee: number
          p_tenant: string
        }
        Returns: undefined
      }
      set_printer_backup: {
        Args: { p_backup?: string; p_branch: string; p_printer: string }
        Returns: undefined
      }
      set_receipt_printer: {
        Args: { p_branch: string; p_printer: Json }
        Returns: undefined
      }
      set_reservation_status: {
        Args: { p_id: string; p_status: string }
        Returns: undefined
      }
      set_sales_lead_status: {
        Args: { p_lead: string; p_status: string }
        Returns: undefined
      }
      set_shop_terms: {
        Args: {
          p_branches: number
          p_cycle: string
          p_features: Json
          p_monthly: number
          p_note: string
          p_plan: string
          p_tenant: string
          p_update?: boolean
          p_yearly: number
        }
        Returns: undefined
      }
      set_staff_wage: {
        Args: {
          p_branch: string
          p_from: string
          p_kind: string
          p_rate: number
          p_user: string
        }
        Returns: undefined
      }
      set_statement_received: {
        Args: { p_amount: number; p_statement: string }
        Returns: undefined
      }
      set_station_printer: {
        Args: {
          p_output: Database["public"]["Enums"]["station_output"]
          p_printer: Json
          p_station: string
        }
        Returns: undefined
      }
      set_stock_alert: {
        Args: { p_branch: string; p_ingredient: string; p_low: number }
        Returns: undefined
      }
      set_stock_sold_out: {
        Args: { p_branch: string; p_on: boolean }
        Returns: undefined
      }
      set_tax_info: { Args: { p_info: Json; p_tenant: string }; Returns: Json }
      set_webhook_active: {
        Args: { p_active: boolean; p_endpoint: string }
        Returns: undefined
      }
      settle_subscription_payment: {
        Args: {
          p_amount: number
          p_charge: string
          p_failure?: string
          p_payment: string
          p_status: string
        }
        Returns: string
      }
      setup_imports: { Args: { p_tenant: string }; Returns: Json }
      shop_contact: { Args: { p_tenant: string }; Returns: Json }
      shop_draft_list: { Args: never; Returns: Json }
      shop_features: { Args: { p_tenant: string }; Returns: Json }
      shop_readiness: { Args: { p_tenant: string }; Returns: Json }
      shop_terms: { Args: { p_tenant: string }; Returns: Json }
      split_bill_evenly: {
        Args: { p_bill: string; p_parts: number }
        Returns: string[]
      }
      split_table_session: {
        Args: {
          p_guests_adult: number
          p_guests_child: number
          p_order_ids?: string[]
          p_session: string
          p_table_ids: string[]
        }
        Returns: string
      }
      staff_clock: {
        Args: { p_device: string; p_secret_hash: string; p_user: string }
        Returns: Json
      }
      staff_overview: { Args: { p_tenant: string }; Returns: Json }
      staff_transfer_list: {
        Args: { p_tenant: string }
        Returns: {
          can_cancel: boolean
          can_decide: boolean
          decided_at: string
          decided_by_name: string
          decision_note: string
          ends_on: string
          from_branch_id: string
          from_branch_name: string
          id: string
          kind: Database["public"]["Enums"]["assignment_kind"]
          note: string
          requested_at: string
          requested_by_name: string
          role_key: string
          role_name: string
          starts_on: string
          status: Database["public"]["Enums"]["transfer_status"]
          to_branch_id: string
          to_branch_name: string
          user_id: string
          user_name: string
        }[]
      }
      staff_transfer_options: { Args: { p_tenant: string }; Returns: Json }
      start_subscription_payment: {
        Args: {
          p_cycle?: string
          p_expected?: number
          p_method: string
          p_plan: string
          p_tenant: string
        }
        Returns: Json
      }
      start_trial: {
        Args: {
          p_business_type: Database["public"]["Enums"]["business_type"]
          p_first_branch_name?: string
          p_name: string
          p_plan_key: string
        }
        Returns: Json
      }
      stock_history: {
        Args: { p_branch: string; p_ingredient: string }
        Returns: Json
      }
      stock_overview: { Args: { p_branch: string }; Returns: Json }
      stop_email: {
        Args: { p_address_hashes: string[]; p_reason: string; p_send?: string }
        Returns: undefined
      }
      submit_sales_lead: {
        Args: {
          p_branch_count: number
          p_contact_name: string
          p_email?: string
          p_message?: string
          p_phone: string
          p_plan_key?: string
          p_privacy_notice_version: string
          p_shop_name: string
        }
        Returns: string
      }
      support_access_list: {
        Args: { p_tenant: string }
        Returns: {
          active: boolean
          changes: number
          expires_at: string
          id: string
          organisation: string
          reason: string
          renewable: boolean
          revoked_at: string
          role_name: string
          starts_at: string
          user_name: string
          via_consent: boolean
        }[]
      }
      support_access_options: { Args: { p_tenant: string }; Returns: Json }
      sync_offline_payment: { Args: { p_payment: Json }; Returns: Json }
      sync_orders: {
        Args: { p_batch: Json }
        Returns: {
          inserted: boolean
          order_id: string
        }[]
      }
      system_notices_public: { Args: never; Returns: Json }
      take_email_post: {
        Args: { p_limit: number; p_post: string; p_retry_failed?: boolean }
        Returns: Json
      }
      take_line_coupons: {
        Args: { p_limit: number; p_promotion: string }
        Returns: Json
      }
      take_line_post: {
        Args: { p_limit: number; p_post: string; p_retry_failed?: boolean }
        Returns: Json
      }
      take_line_reports: {
        Args: { p_day_close?: string; p_limit: number; p_report?: string }
        Returns: Json
      }
      take_over_tenant: { Args: { p_tenant: string }; Returns: undefined }
      take_request: { Args: { p_request: string }; Returns: undefined }
      take_webhooks: { Args: { p_limit?: number }; Returns: Json }
      tax_info: { Args: { p_tenant: string }; Returns: Json }
      test_webhook: { Args: { p_endpoint: string }; Returns: string }
      touch_branch_screen: {
        Args: { p_branch: string; p_device: string; p_screen: string }
        Returns: undefined
      }
      undo_ai_change: {
        Args: { p_change: string; p_hash: string }
        Returns: Json
      }
      unsubscribe_member_email: { Args: { p_hash: string }; Returns: undefined }
      update_branch: {
        Args: { p_address?: string; p_branch: string; p_name: string }
        Returns: Json
      }
      update_session_guests: {
        Args: {
          p_guests_adult: number
          p_guests_child: number
          p_session: string
        }
        Returns: undefined
      }
      upsert_line_customer:
        | {
            Args: {
              p_line_user_id: string
              p_name: string
              p_picture_url?: string
              p_tenant: string
            }
            Returns: Json
          }
        | {
            Args: {
              p_line_user_id: string
              p_marketing: boolean
              p_name: string
              p_picture_url: string
              p_privacy_version: string
              p_tenant: string
            }
            Returns: Json
          }
      void_bill: {
        Args: {
          p_bill: string
          p_reason: string
          p_refund_method?: Database["public"]["Enums"]["payment_method"]
        }
        Returns: undefined
      }
      void_time_entry: {
        Args: { p_branch: string; p_id: string; p_reason: string }
        Returns: undefined
      }
    }
    Enums: {
      assignment_kind: "permanent" | "loan"
      bill_status: "open" | "paid" | "voided"
      business_type: "cafe" | "made_to_order" | "shabu" | "other"
      floor_element_kind:
        | "zone"
        | "wall"
        | "door"
        | "window"
        | "counter"
        | "kitchen"
        | "bar"
        | "restroom"
        | "stairs"
        | "plant"
        | "label"
        | "cashier"
        | "buffet"
        | "sofa"
        | "pillar"
        | "fridge"
        | "sink"
        | "screen"
        | "custom"
      order_channel: "dine_in" | "takeaway" | "qr" | "line" | "delivery"
      order_item_status:
        | "pending"
        | "sent"
        | "preparing"
        | "ready"
        | "served"
        | "voided"
      order_status: "open" | "completed" | "voided"
      pay_timing: "before" | "after"
      payment_method: "cash" | "promptpay" | "card" | "transfer" | "other"
      payment_status: "pending" | "confirmed" | "rejected"
      platform_role: "admin" | "sales" | "setup"
      print_job_status: "queued" | "printing" | "done" | "failed"
      role_scope: "tenant" | "branch"
      session_status: "open" | "billing" | "closed"
      station_output: "screen" | "printer" | "both"
      tenant_manager: "platform" | "partner"
      tenant_status: "trial" | "active" | "suspended" | "closed"
      transfer_status: "pending" | "approved" | "rejected" | "cancelled"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      assignment_kind: ["permanent", "loan"],
      bill_status: ["open", "paid", "voided"],
      business_type: ["cafe", "made_to_order", "shabu", "other"],
      floor_element_kind: [
        "zone",
        "wall",
        "door",
        "window",
        "counter",
        "kitchen",
        "bar",
        "restroom",
        "stairs",
        "plant",
        "label",
        "cashier",
        "buffet",
        "sofa",
        "pillar",
        "fridge",
        "sink",
        "screen",
        "custom",
      ],
      order_channel: ["dine_in", "takeaway", "qr", "line", "delivery"],
      order_item_status: [
        "pending",
        "sent",
        "preparing",
        "ready",
        "served",
        "voided",
      ],
      order_status: ["open", "completed", "voided"],
      pay_timing: ["before", "after"],
      payment_method: ["cash", "promptpay", "card", "transfer", "other"],
      payment_status: ["pending", "confirmed", "rejected"],
      platform_role: ["admin", "sales", "setup"],
      print_job_status: ["queued", "printing", "done", "failed"],
      role_scope: ["tenant", "branch"],
      session_status: ["open", "billing", "closed"],
      station_output: ["screen", "printer", "both"],
      tenant_manager: ["platform", "partner"],
      tenant_status: ["trial", "active", "suspended", "closed"],
      transfer_status: ["pending", "approved", "rejected", "cancelled"],
    },
  },
} as const

