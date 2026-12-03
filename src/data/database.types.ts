
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "care_suggestions": {
                  Row: {
                    "description": string | null,"description_url": string | null,"looked_up_at": string,"species_key": string,"summer_interval_days": number | null,"winter_interval_days": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "description"?: string | null,"description_url"?: string | null,"looked_up_at"?: string,"species_key": string,"summer_interval_days"?: number | null,"winter_interval_days"?: number | null
                  }
                  Update: {
                    "description"?: string | null,"description_url"?: string | null,"looked_up_at"?: string,"species_key"?: string,"summer_interval_days"?: number | null,"winter_interval_days"?: number | null
                  }
                  Relationships: [
                    
                  ]
                },"devices": {
                  Row: {
                    "auth": string | null,"member_id": string,"p256dh": string | null,"platform": string,"token": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auth"?: string | null,"member_id": string,"p256dh"?: string | null,"platform": string,"token": string,"updated_at"?: string
                  }
                  Update: {
                    "auth"?: string | null,"member_id"?: string,"p256dh"?: string | null,"platform"?: string,"token"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "devices_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["user_id"]
    }
                  ]
                },"households": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"invite_code": string,"name": string,"winter_end_day": number,"winter_end_month": number,"winter_start_day": number,"winter_start_month": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"invite_code": string,"name": string,"winter_end_day"?: number,"winter_end_month"?: number,"winter_start_day"?: number,"winter_start_month"?: number
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"invite_code"?: string,"name"?: string,"winter_end_day"?: number,"winter_end_month"?: number,"winter_start_day"?: number,"winter_start_month"?: number
                  }
                  Relationships: [
                    
                  ]
                },"members": {
                  Row: {
                    "email": string,"household_id": string,"joined_at": string,"reminder_style": string,"reminder_time": string,"reminders_paused": boolean,"time_zone": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "email": string,"household_id": string,"joined_at"?: string,"reminder_style"?: string,"reminder_time"?: string,"reminders_paused"?: boolean,"time_zone"?: string,"user_id": string
                  }
                  Update: {
                    "email"?: string,"household_id"?: string,"joined_at"?: string,"reminder_style"?: string,"reminder_time"?: string,"reminders_paused"?: boolean,"time_zone"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "members_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"mutes": {
                  Row: {
                    "created_at": string,"member_id": string,"plant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"member_id": string,"plant_id": string
                  }
                  Update: {
                    "created_at"?: string,"member_id"?: string,"plant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mutes_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "mutes_plant_id_fkey"
      columns: ["plant_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id"]
    }
                  ]
                },"plants": {
                  Row: {
                    "created_at": string,"description": string,"description_source_url": string | null,"household_id": string,"id": string,"name": string,"photo_path": string | null,"room_id": string,"species_common_name": string | null,"species_scientific_name": string | null,"summer_interval_days": number,"winter_interval_days": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"description"?: string,"description_source_url"?: string | null,"household_id"?: string,"id"?: string,"name": string,"photo_path"?: string | null,"room_id": string,"species_common_name"?: string | null,"species_scientific_name"?: string | null,"summer_interval_days": number,"winter_interval_days": number
                  }
                  Update: {
                    "created_at"?: string,"description"?: string,"description_source_url"?: string | null,"household_id"?: string,"id"?: string,"name"?: string,"photo_path"?: string | null,"room_id"?: string,"species_common_name"?: string | null,"species_scientific_name"?: string | null,"summer_interval_days"?: number,"winter_interval_days"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "plants_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "plants_room_fkey"
      columns: ["room_id","household_id"]
isOneToOne: false
      referencedRelation: "rooms"
      referencedColumns: ["id","household_id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "display_name": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "display_name": string,"user_id": string
                  }
                  Update: {
                    "display_name"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"reminder_snoozes": {
                  Row: {
                    "member_id": string,"plant_id": string,"through": string
                  }
                  ComputedFields: never
                  Insert: {
                    "member_id": string,"plant_id": string,"through": string
                  }
                  Update: {
                    "member_id"?: string,"plant_id"?: string,"through"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reminder_snoozes_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "reminder_snoozes_plant_id_fkey"
      columns: ["plant_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id"]
    }
                  ]
                },"reminders_sent": {
                  Row: {
                    "day": string,"member_id": string,"plant_id": string,"sent_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "day": string,"member_id": string,"plant_id": string,"sent_at"?: string
                  }
                  Update: {
                    "day"?: string,"member_id"?: string,"plant_id"?: string,"sent_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reminders_sent_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["user_id"]
    },{
      foreignKeyName: "reminders_sent_plant_id_fkey"
      columns: ["plant_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id"]
    }
                  ]
                },"rooms": {
                  Row: {
                    "created_at": string,"household_id": string,"id": string,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"household_id"?: string,"id"?: string,"name": string
                  }
                  Update: {
                    "created_at"?: string,"household_id"?: string,"id"?: string,"name"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "rooms_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"species": {
                  Row: {
                    "common_names": (string)[],"refreshed_at": string,"scientific_name": string,"search_text": string
                  }
                  ComputedFields: never
                  Insert: {
                    "common_names"?: (string)[],"refreshed_at": string,"scientific_name": string,"search_text"?: never
                  }
                  Update: {
                    "common_names"?: (string)[],"refreshed_at"?: string,"scientific_name"?: string,"search_text"?: never
                  }
                  Relationships: [
                    
                  ]
                },"watered_pushes": {
                  Row: {
                    "queued_at": string,"watering_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "queued_at"?: string,"watering_id": string
                  }
                  Update: {
                    "queued_at"?: string,"watering_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "watered_pushes_watering_id_fkey"
      columns: ["watering_id"]
isOneToOne: true
      referencedRelation: "waterings"
      referencedColumns: ["id"]
    }
                  ]
                },"waterings": {
                  Row: {
                    "household_id": string,"id": string,"member_id": string | null,"plant_id": string,"watered_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "household_id"?: string,"id"?: string,"member_id"?: string | null,"plant_id": string,"watered_at"?: string
                  }
                  Update: {
                    "household_id"?: string,"id"?: string,"member_id"?: string | null,"plant_id"?: string,"watered_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "waterings_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "waterings_plant_fkey"
      columns: ["plant_id","household_id"]
isOneToOne: false
      referencedRelation: "plants"
      referencedColumns: ["id","household_id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "cached_care_suggestion":
{ Args: { "scientific_name": string }; Returns: Json
                           },
"claim_reminders":
{ Args: { "reminders": Json }; Returns: {
              "day": string,"member_id": string,"plant_id": string
            }[]
                           },
"claim_watered_pushes":
{ Args: Record<PropertyKey, never>; Returns: {
              "devices": Json,"plant_id": string,"plant_name": string,"queued_at": string,"watered_by": string,"watering_id": string
            }[]
                           },
"create_household":
{ Args: { "name": string }; Returns: {
              "created_at": string,
"created_by": string | null,
"id": string,
"invite_code": string,
"name": string,
"winter_end_day": number,
"winter_end_month": number,
"winter_start_day": number,
"winter_start_month": number
            }
                          SetofOptions: {
        from: "*"
        to: "households"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_plant":
{ Args: { "description": string,"description_source_url"?: string,"last_watered_at": string,"name": string,"room_id": string,"species_common_name"?: string,"species_scientific_name"?: string,"summer_interval_days": number,"winter_interval_days": number }; Returns: string
                           },
"delete_room":
{ Args: { "room_id": string }; Returns: undefined
                           },
"forget_devices":
{ Args: { "tokens": (string)[] }; Returns: undefined
                           },
"join_household":
{ Args: { "invite_code": string }; Returns: {
              "created_at": string,
"created_by": string | null,
"id": string,
"invite_code": string,
"name": string,
"winter_end_day": number,
"winter_end_month": number,
"winter_start_day": number,
"winter_start_month": number
            }
                          SetofOptions: {
        from: "*"
        to: "households"
        isOneToOne: true
        isSetofReturn: false
      } },
"leave_household":
{ Args: { "delete_household"?: boolean,"member_id": string }; Returns: string
                           },
"record_watering":
{ Args: { "plant_id": string,"watered_at": string,"watering_id": string }; Returns: {
              "household_id": string,
"id": string,
"member_id": string | null,
"plant_id": string,
"watered_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "waterings"
        isOneToOne: true
        isSetofReturn: false
      } },
"register_device":
{ Args: { "platform": string,"token": string }; Returns: undefined
                           },
"register_web_device":
{ Args: { "auth": string,"endpoint": string,"p256dh": string }; Returns: undefined
                           },
"release_reminders":
{ Args: { "reminders": Json }; Returns: undefined
                           },
"release_watered_pushes":
{ Args: { "pushes": Json }; Returns: undefined
                           },
"reminder_job_mutes":
{ Args: Record<PropertyKey, never>; Returns: {
              "member_id": string,"muted_plant_ids": (string)[],"paused": boolean
            }[]
                           },
"reminder_job_snoozes":
{ Args: Record<PropertyKey, never>; Returns: {
              "member_id": string,"plant_id": string,"through": string
            }[]
                           },
"reminder_job_state":
{ Args: { "now": string }; Returns: {
              "household_id": string,"members": Json,"plants": Json,"winter": Json
            }[]
                           },
"remove_member":
{ Args: { "member_id": string }; Returns: undefined
                           },
"remove_species_not_refreshed_since":
{ Args: { "refreshed_at": string }; Returns: number
                           },
"save_care_suggestion":
{ Args: { "scientific_name": string,"suggestion": Json }; Returns: undefined
                           },
"save_species":
{ Args: { "refreshed_at": string,"species_page": Json }; Returns: number
                           },
"search_species":
{ Args: { "max_results"?: number,"query": string }; Returns: {
              "common_name": string,"scientific_name": string
            }[]
                           },
"set_display_name":
{ Args: { "display_name": string }; Returns: string
                           },
"set_plant_muted":
{ Args: { "muted": boolean,"plant_id": string }; Returns: undefined
                           },
"set_reminder_settings":
{ Args: { "reminder_time"?: string,"time_zone"?: string }; Returns: undefined
                           },
"set_reminder_style":
{ Args: { "reminder_style": string }; Returns: undefined
                           },
"set_reminders_paused":
{ Args: { "paused": boolean }; Returns: undefined
                           },
"set_winter":
{ Args: { "end_day": number,"end_month": number,"start_day": number,"start_month": number }; Returns: {
              "created_at": string,
"created_by": string | null,
"id": string,
"invite_code": string,
"name": string,
"winter_end_day": number,
"winter_end_month": number,
"winter_start_day": number,
"winter_start_month": number
            }
                          SetofOptions: {
        from: "*"
        to: "households"
        isOneToOne: true
        isSetofReturn: false
      } },
"snooze_reminder":
{ Args: { "plant_id": string,"through": string }; Returns: undefined
                           },
"undo_watering":
{ Args: { "watering_id": string }; Returns: undefined
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
