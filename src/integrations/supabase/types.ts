export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      affiliate_link_clicks: {
        Row: {
          clicked_at: string | null
          id: string
          provider: string
          source_location: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          clicked_at?: string | null
          id?: string
          provider: string
          source_location?: string | null
          user_id?: string | null
        }
        Update: {
          clicked_at?: string | null
          id?: string
          provider?: string
          source_location?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "affiliate_link_clicks_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      analyses: {
        Row: {
          analysis_confidence: number | null
          analysis_stage: string | null
          analysis_status: string
          blueprint: Json | null
          created_at: string | null
          dna_analysis: Json | null
          error_message: string | null
          evidence: Json | null
          id: string
          instagram_url: string
          last_progress_at: string | null
          model_used: string | null
          pending_attempt_id: string | null
          pending_charge_amount: number | null
          performance_score: number | null
          post_type: string | null
          scraped_data: Json | null
          source_account: string | null
          source_caption: string | null
          stage_claimed_until: string | null
          transcript: string | null
          transcript_segments: Json | null
          user_id: string
          viral_band: string | null
          viral_factors: Json | null
          viral_score: number | null
        }
        ComputedFields: never
        Insert: {
          analysis_confidence?: number | null
          analysis_stage?: string | null
          analysis_status?: string
          blueprint?: Json | null
          created_at?: string | null
          dna_analysis?: Json | null
          error_message?: string | null
          evidence?: Json | null
          id?: string
          instagram_url: string
          last_progress_at?: string | null
          model_used?: string | null
          pending_attempt_id?: string | null
          pending_charge_amount?: number | null
          performance_score?: number | null
          post_type?: string | null
          scraped_data?: Json | null
          source_account?: string | null
          source_caption?: string | null
          stage_claimed_until?: string | null
          transcript?: string | null
          transcript_segments?: Json | null
          user_id: string
          viral_band?: string | null
          viral_factors?: Json | null
          viral_score?: number | null
        }
        Update: {
          analysis_confidence?: number | null
          analysis_stage?: string | null
          analysis_status?: string
          blueprint?: Json | null
          created_at?: string | null
          dna_analysis?: Json | null
          error_message?: string | null
          evidence?: Json | null
          id?: string
          instagram_url?: string
          last_progress_at?: string | null
          model_used?: string | null
          pending_attempt_id?: string | null
          pending_charge_amount?: number | null
          performance_score?: number | null
          post_type?: string | null
          scraped_data?: Json | null
          source_account?: string | null
          source_caption?: string | null
          stage_claimed_until?: string | null
          transcript?: string | null
          transcript_segments?: Json | null
          user_id?: string
          viral_band?: string | null
          viral_factors?: Json | null
          viral_score?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "analyses_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      analytics_snapshots: {
        Row: {
          fetched_at: string | null
          followers_count: number | null
          id: string
          impressions: number | null
          platform: string
          profile_views: number | null
          raw_response: Json | null
          reach: number | null
          snapshot_date: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          fetched_at?: string | null
          followers_count?: number | null
          id?: string
          impressions?: number | null
          platform: string
          profile_views?: number | null
          raw_response?: Json | null
          reach?: number | null
          snapshot_date?: string
          user_id: string
        }
        Update: {
          fetched_at?: string | null
          followers_count?: number | null
          id?: string
          impressions?: number | null
          platform?: string
          profile_views?: number | null
          raw_response?: Json | null
          reach?: number | null
          snapshot_date?: string
          user_id?: string
        }
        Relationships: []
      }
      assembly_jobs: {
        Row: {
          billed: number
          billing_balance: string
          bridge_job_id: string | null
          callback_token_hash: string | null
          clip_snapshot: NonNullable<Json>
          created_at: string
          duration_seconds: number
          environment: string
          failure_reason: string | null
          id: string
          input: NonNullable<Json>
          lease_until: string | null
          project_id: string
          provider: string
          provider_job_id: string | null
          refunded_at: string | null
          render_quote_usd: number
          request_key: string
          result_path: string | null
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          billed?: number
          billing_balance?: string
          bridge_job_id?: string | null
          callback_token_hash?: string | null
          clip_snapshot?: NonNullable<Json>
          created_at?: string
          duration_seconds?: number
          environment?: string
          failure_reason?: string | null
          id?: string
          input?: NonNullable<Json>
          lease_until?: string | null
          project_id: string
          provider?: string
          provider_job_id?: string | null
          refunded_at?: string | null
          render_quote_usd?: number
          request_key: string
          result_path?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          billed?: number
          billing_balance?: string
          bridge_job_id?: string | null
          callback_token_hash?: string | null
          clip_snapshot?: NonNullable<Json>
          created_at?: string
          duration_seconds?: number
          environment?: string
          failure_reason?: string | null
          id?: string
          input?: NonNullable<Json>
          lease_until?: string | null
          project_id?: string
          provider?: string
          provider_job_id?: string | null
          refunded_at?: string | null
          render_quote_usd?: number
          request_key?: string
          result_path?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assembly_jobs_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_inspiration_projects"
            referencedColumns: ["id"]
          },
        ]
      }
      calendar_items: {
        Row: {
          ai_notes: string | null
          audience: string | null
          campaign_id: string | null
          caption: string | null
          confidence: number | null
          created_at: string
          cta: string | null
          hashtags: string[] | null
          hook: string | null
          id: string
          niche: string | null
          objective: string | null
          platforms: string[] | null
          post_type: string | null
          priority: string | null
          research_report_id: string | null
          scheduled_for: string
          status: string
          title: string | null
          updated_at: string
          user_id: string
          visual_idea: string | null
        }
        ComputedFields: never
        Insert: {
          ai_notes?: string | null
          audience?: string | null
          campaign_id?: string | null
          caption?: string | null
          confidence?: number | null
          created_at?: string
          cta?: string | null
          hashtags?: string[] | null
          hook?: string | null
          id?: string
          niche?: string | null
          objective?: string | null
          platforms?: string[] | null
          post_type?: string | null
          priority?: string | null
          research_report_id?: string | null
          scheduled_for: string
          status?: string
          title?: string | null
          updated_at?: string
          user_id: string
          visual_idea?: string | null
        }
        Update: {
          ai_notes?: string | null
          audience?: string | null
          campaign_id?: string | null
          caption?: string | null
          confidence?: number | null
          created_at?: string
          cta?: string | null
          hashtags?: string[] | null
          hook?: string | null
          id?: string
          niche?: string | null
          objective?: string | null
          platforms?: string[] | null
          post_type?: string | null
          priority?: string | null
          research_report_id?: string | null
          scheduled_for?: string
          status?: string
          title?: string | null
          updated_at?: string
          user_id?: string
          visual_idea?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "calendar_items_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calendar_items_research_report_id_fkey"
            columns: ["research_report_id"]
            isOneToOne: false
            referencedRelation: "research_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      campaigns: {
        Row: {
          ai_summary: string | null
          audience: string | null
          business_type: string | null
          content_mix: NonNullable<Json>
          created_at: string
          duration_days: number
          goal: string | null
          id: string
          name: string
          platforms: string[]
          research_report_id: string | null
          start_date: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ai_summary?: string | null
          audience?: string | null
          business_type?: string | null
          content_mix?: NonNullable<Json>
          created_at?: string
          duration_days?: number
          goal?: string | null
          id?: string
          name: string
          platforms?: string[]
          research_report_id?: string | null
          start_date?: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          ai_summary?: string | null
          audience?: string | null
          business_type?: string | null
          content_mix?: NonNullable<Json>
          created_at?: string
          duration_days?: number
          goal?: string | null
          id?: string
          name?: string
          platforms?: string[]
          research_report_id?: string | null
          start_date?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaigns_research_report_id_fkey"
            columns: ["research_report_id"]
            isOneToOne: false
            referencedRelation: "research_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      clones: {
        Row: {
          analysis_id: string
          angle: string | null
          angle_type: string | null
          attempt_id: string | null
          caption: string | null
          created_at: string | null
          cta: string | null
          hook: string | null
          id: string
          story_structure: string | null
          user_id: string
          version_number: number
          visual_direction: string | null
        }
        ComputedFields: never
        Insert: {
          analysis_id: string
          angle?: string | null
          angle_type?: string | null
          attempt_id?: string | null
          caption?: string | null
          created_at?: string | null
          cta?: string | null
          hook?: string | null
          id?: string
          story_structure?: string | null
          user_id: string
          version_number: number
          visual_direction?: string | null
        }
        Update: {
          analysis_id?: string
          angle?: string | null
          angle_type?: string | null
          attempt_id?: string | null
          caption?: string | null
          created_at?: string | null
          cta?: string | null
          hook?: string | null
          id?: string
          story_structure?: string | null
          user_id?: string
          version_number?: number
          visual_direction?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "clones_analysis_id_fkey"
            columns: ["analysis_id"]
            isOneToOne: false
            referencedRelation: "analyses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clones_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      competitor_watchlist: {
        Row: {
          created_at: string
          display_name: string | null
          handle: string
          id: string
          last_report_id: string | null
          platform: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name?: string | null
          handle: string
          id?: string
          last_report_id?: string | null
          platform?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          handle?: string
          id?: string
          last_report_id?: string | null
          platform?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "competitor_watchlist_last_report_id_fkey"
            columns: ["last_report_id"]
            isOneToOne: false
            referencedRelation: "research_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      content_ideas: {
        Row: {
          audience_interest_score: number | null
          business_value_score: number | null
          caption_opener: string | null
          category: string | null
          competition_score: number | null
          confidence_score: number | null
          created_at: string
          cta: string | null
          description: string | null
          difficulty_score: number | null
          format: string | null
          hashtags: Json | null
          hook: string | null
          id: string
          idea_number: number | null
          platform: string | null
          predicted_virality_basis: number | null
          production_difficulty: string | null
          production_time_score: number | null
          research_report_id: string | null
          saved_to_planner: boolean
          title: string
          updated_at: string
          user_id: string
          viral_mechanism: string | null
          virality_score: number | null
          why_it_works: string | null
        }
        ComputedFields: never
        Insert: {
          audience_interest_score?: number | null
          business_value_score?: number | null
          caption_opener?: string | null
          category?: string | null
          competition_score?: number | null
          confidence_score?: number | null
          created_at?: string
          cta?: string | null
          description?: string | null
          difficulty_score?: number | null
          format?: string | null
          hashtags?: Json | null
          hook?: string | null
          id?: string
          idea_number?: number | null
          platform?: string | null
          predicted_virality_basis?: number | null
          production_difficulty?: string | null
          production_time_score?: number | null
          research_report_id?: string | null
          saved_to_planner?: boolean
          title: string
          updated_at?: string
          user_id: string
          viral_mechanism?: string | null
          virality_score?: number | null
          why_it_works?: string | null
        }
        Update: {
          audience_interest_score?: number | null
          business_value_score?: number | null
          caption_opener?: string | null
          category?: string | null
          competition_score?: number | null
          confidence_score?: number | null
          created_at?: string
          cta?: string | null
          description?: string | null
          difficulty_score?: number | null
          format?: string | null
          hashtags?: Json | null
          hook?: string | null
          id?: string
          idea_number?: number | null
          platform?: string | null
          predicted_virality_basis?: number | null
          production_difficulty?: string | null
          production_time_score?: number | null
          research_report_id?: string | null
          saved_to_planner?: boolean
          title?: string
          updated_at?: string
          user_id?: string
          viral_mechanism?: string | null
          virality_score?: number | null
          why_it_works?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "content_ideas_research_report_id_fkey"
            columns: ["research_report_id"]
            isOneToOne: false
            referencedRelation: "research_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      copy_runs: {
        Row: {
          action: string
          analysis_id: string | null
          attempt_id: string
          cache_key: string
          created_at: string
          error_message: string | null
          id: string
          output: Json | null
          project_id: string | null
          status: string
          updated_at: string
          usage: Json | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          analysis_id?: string | null
          attempt_id?: string
          cache_key: string
          created_at?: string
          error_message?: string | null
          id?: string
          output?: Json | null
          project_id?: string | null
          status?: string
          updated_at?: string
          usage?: Json | null
          user_id: string
        }
        Update: {
          action?: string
          analysis_id?: string | null
          attempt_id?: string
          cache_key?: string
          created_at?: string
          error_message?: string | null
          id?: string
          output?: Json | null
          project_id?: string | null
          status?: string
          updated_at?: string
          usage?: Json | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "copy_runs_analysis_id_fkey"
            columns: ["analysis_id"]
            isOneToOne: false
            referencedRelation: "analyses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "copy_runs_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      creation_drafts: {
        Row: {
          completed: boolean
          id: string
          state: NonNullable<Json>
          step: number
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completed?: boolean
          id?: string
          state?: NonNullable<Json>
          step?: number
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          completed?: boolean
          id?: string
          state?: NonNullable<Json>
          step?: number
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      credit_ledger: {
        Row: {
          attempt_id: string | null
          created_at: string
          credit_kind: string
          delta: number
          expires_at: string | null
          id: string
          reason: string
          related_entity_id: string | null
          related_entity_type: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempt_id?: string | null
          created_at?: string
          credit_kind: string
          delta: number
          expires_at?: string | null
          id?: string
          reason: string
          related_entity_id?: string | null
          related_entity_type?: string | null
          user_id: string
        }
        Update: {
          attempt_id?: string | null
          created_at?: string
          credit_kind?: string
          delta?: number
          expires_at?: string | null
          id?: string
          reason?: string
          related_entity_id?: string | null
          related_entity_type?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "credit_ledger_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      film_audio_attempts: {
        Row: {
          billed: number
          created_at: string
          estimated_usd: number
          failure_reason: string | null
          id: string
          input: NonNullable<Json>
          kind: string
          project_id: string
          request_key: string
          result: Json | null
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          billed: number
          created_at?: string
          estimated_usd: number
          failure_reason?: string | null
          id?: string
          input?: NonNullable<Json>
          kind: string
          project_id: string
          request_key: string
          result?: Json | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          billed?: number
          created_at?: string
          estimated_usd?: number
          failure_reason?: string | null
          id?: string
          input?: NonNullable<Json>
          kind?: string
          project_id?: string
          request_key?: string
          result?: Json | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "film_audio_attempts_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_inspiration_projects"
            referencedColumns: ["id"]
          },
        ]
      }
      film_narration_attempts: {
        Row: {
          billed: number
          captions: Json | null
          created_at: string
          duration_seconds: number | null
          estimated_usd: number
          failure_reason: string | null
          id: string
          project_id: string
          request_key: string
          result_path: string | null
          script: string
          status: string
          updated_at: string
          usage: Json | null
          user_id: string
          voice_id: string
        }
        ComputedFields: never
        Insert: {
          billed: number
          captions?: Json | null
          created_at?: string
          duration_seconds?: number | null
          estimated_usd: number
          failure_reason?: string | null
          id?: string
          project_id: string
          request_key: string
          result_path?: string | null
          script: string
          status?: string
          updated_at?: string
          usage?: Json | null
          user_id: string
          voice_id: string
        }
        Update: {
          billed?: number
          captions?: Json | null
          created_at?: string
          duration_seconds?: number | null
          estimated_usd?: number
          failure_reason?: string | null
          id?: string
          project_id?: string
          request_key?: string
          result_path?: string | null
          script?: string
          status?: string
          updated_at?: string
          usage?: Json | null
          user_id?: string
          voice_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "film_narration_attempts_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_inspiration_projects"
            referencedColumns: ["id"]
          },
        ]
      }
      inspiration_collector_control: {
        Row: {
          id: boolean
          lease_until: string | null
          token_hash: string | null
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          lease_until?: string | null
          token_hash?: string | null
        }
        Update: {
          id?: boolean
          lease_until?: string | null
          token_hash?: string | null
        }
        Relationships: []
      }
      multiplied_content: {
        Row: {
          analysis_id: string
          content: string
          created_at: string | null
          format: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          analysis_id: string
          content: string
          created_at?: string | null
          format: string
          id?: string
          user_id: string
        }
        Update: {
          analysis_id?: string
          content?: string
          created_at?: string | null
          format?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "multiplied_content_analysis_id_fkey"
            columns: ["analysis_id"]
            isOneToOne: false
            referencedRelation: "analyses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "multiplied_content_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      post_analytics: {
        Row: {
          comments: number | null
          engagement_rate: number | null
          id: string
          impressions: number | null
          last_fetched_at: string | null
          likes: number | null
          platform: string
          platform_post_id: string | null
          publishing_result_id: string | null
          raw_response: Json | null
          reach: number | null
          saves: number | null
          shares: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          comments?: number | null
          engagement_rate?: number | null
          id?: string
          impressions?: number | null
          last_fetched_at?: string | null
          likes?: number | null
          platform: string
          platform_post_id?: string | null
          publishing_result_id?: string | null
          raw_response?: Json | null
          reach?: number | null
          saves?: number | null
          shares?: number | null
          user_id: string
        }
        Update: {
          comments?: number | null
          engagement_rate?: number | null
          id?: string
          impressions?: number | null
          last_fetched_at?: string | null
          likes?: number | null
          platform?: string
          platform_post_id?: string | null
          publishing_result_id?: string | null
          raw_response?: Json | null
          reach?: number | null
          saves?: number | null
          shares?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_analytics_publishing_result_id_fkey"
            columns: ["publishing_result_id"]
            isOneToOne: false
            referencedRelation: "publishing_results"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          analyses_limit: number | null
          analyses_used: number | null
          avatar_url: string | null
          brand_kit: NonNullable<Json>
          country: string | null
          created_at: string | null
          default_niche: string | null
          full_name: string | null
          id: string
          language: string | null
          last_login_at: string | null
          onboarding: Json | null
          onboarding_completed_at: string | null
          plan: Database["public"]["Enums"]["plan_type"] | null
          role: Database["public"]["Enums"]["app_role"] | null
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          timezone: string | null
          updated_at: string | null
          workspace_name: string | null
        }
        ComputedFields: never
        Insert: {
          analyses_limit?: number | null
          analyses_used?: number | null
          avatar_url?: string | null
          brand_kit?: NonNullable<Json>
          country?: string | null
          created_at?: string | null
          default_niche?: string | null
          full_name?: string | null
          id: string
          language?: string | null
          last_login_at?: string | null
          onboarding?: Json | null
          onboarding_completed_at?: string | null
          plan?: Database["public"]["Enums"]["plan_type"] | null
          role?: Database["public"]["Enums"]["app_role"] | null
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          timezone?: string | null
          updated_at?: string | null
          workspace_name?: string | null
        }
        Update: {
          analyses_limit?: number | null
          analyses_used?: number | null
          avatar_url?: string | null
          brand_kit?: NonNullable<Json>
          country?: string | null
          created_at?: string | null
          default_niche?: string | null
          full_name?: string | null
          id?: string
          language?: string | null
          last_login_at?: string | null
          onboarding?: Json | null
          onboarding_completed_at?: string | null
          plan?: Database["public"]["Enums"]["plan_type"] | null
          role?: Database["public"]["Enums"]["app_role"] | null
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          timezone?: string | null
          updated_at?: string | null
          workspace_name?: string | null
        }
        Relationships: []
      }
      project_assets: {
        Row: {
          asset_type: string
          created_at: string
          filename: string | null
          id: string
          metadata: Json | null
          project_id: string
          source: string
          url: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          asset_type: string
          created_at?: string
          filename?: string | null
          id?: string
          metadata?: Json | null
          project_id: string
          source: string
          url: string
          user_id: string
        }
        Update: {
          asset_type?: string
          created_at?: string
          filename?: string | null
          id?: string
          metadata?: Json | null
          project_id?: string
          source?: string
          url?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_assets_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          analysis_id: string | null
          created_at: string
          dna_analysis: Json | null
          exports: NonNullable<Json>
          format: string
          id: string
          project_data: Json | null
          source_account: string | null
          source_thumbnail: string | null
          source_url: string | null
          status: string
          title: string
          updated_at: string
          user_id: string
          user_preferences: Json | null
        }
        ComputedFields: never
        Insert: {
          analysis_id?: string | null
          created_at?: string
          dna_analysis?: Json | null
          exports?: NonNullable<Json>
          format: string
          id?: string
          project_data?: Json | null
          source_account?: string | null
          source_thumbnail?: string | null
          source_url?: string | null
          status?: string
          title: string
          updated_at?: string
          user_id: string
          user_preferences?: Json | null
        }
        Update: {
          analysis_id?: string | null
          created_at?: string
          dna_analysis?: Json | null
          exports?: NonNullable<Json>
          format?: string
          id?: string
          project_data?: Json | null
          source_account?: string | null
          source_thumbnail?: string | null
          source_url?: string | null
          status?: string
          title?: string
          updated_at?: string
          user_id?: string
          user_preferences?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "projects_analysis_id_fkey"
            columns: ["analysis_id"]
            isOneToOne: false
            referencedRelation: "analyses"
            referencedColumns: ["id"]
          },
        ]
      }
      publishing_jobs: {
        Row: {
          caption_per_platform: NonNullable<Json>
          content_type: string
          created_at: string | null
          facebook_page_id: string | null
          hashtags_per_platform: Json | null
          id: string
          last_error_message: string | null
          linkedin_org_urn: string | null
          max_retries: number | null
          media_urls: string[] | null
          pinterest_board_id: string | null
          platforms: string[]
          project_id: string | null
          published_at: string | null
          retry_count: number | null
          scheduled_at: string | null
          status: string
          title: string | null
          updated_at: string | null
          upload_post_job_id: string | null
          upload_post_request_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          caption_per_platform?: NonNullable<Json>
          content_type: string
          created_at?: string | null
          facebook_page_id?: string | null
          hashtags_per_platform?: Json | null
          id?: string
          last_error_message?: string | null
          linkedin_org_urn?: string | null
          max_retries?: number | null
          media_urls?: string[] | null
          pinterest_board_id?: string | null
          platforms: string[]
          project_id?: string | null
          published_at?: string | null
          retry_count?: number | null
          scheduled_at?: string | null
          status?: string
          title?: string | null
          updated_at?: string | null
          upload_post_job_id?: string | null
          upload_post_request_id?: string | null
          user_id: string
        }
        Update: {
          caption_per_platform?: NonNullable<Json>
          content_type?: string
          created_at?: string | null
          facebook_page_id?: string | null
          hashtags_per_platform?: Json | null
          id?: string
          last_error_message?: string | null
          linkedin_org_urn?: string | null
          max_retries?: number | null
          media_urls?: string[] | null
          pinterest_board_id?: string | null
          platforms?: string[]
          project_id?: string | null
          published_at?: string | null
          retry_count?: number | null
          scheduled_at?: string | null
          status?: string
          title?: string | null
          updated_at?: string | null
          upload_post_job_id?: string | null
          upload_post_request_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "publishing_jobs_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      publishing_results: {
        Row: {
          attempted_at: string | null
          completed_at: string | null
          created_at: string | null
          error_code: string | null
          error_is_retryable: boolean | null
          error_message: string | null
          id: string
          job_id: string
          platform: string
          platform_post_id: string | null
          post_url: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempted_at?: string | null
          completed_at?: string | null
          created_at?: string | null
          error_code?: string | null
          error_is_retryable?: boolean | null
          error_message?: string | null
          id?: string
          job_id: string
          platform: string
          platform_post_id?: string | null
          post_url?: string | null
          status?: string
          user_id: string
        }
        Update: {
          attempted_at?: string | null
          completed_at?: string | null
          created_at?: string | null
          error_code?: string | null
          error_is_retryable?: boolean | null
          error_message?: string | null
          id?: string
          job_id?: string
          platform?: string
          platform_post_id?: string | null
          post_url?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "publishing_results_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "publishing_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      publishing_settings: {
        Row: {
          auto_publish_enabled: boolean | null
          caption_preference: string | null
          default_cta: string | null
          default_platforms: string[] | null
          default_post_times: Json | null
          default_scheduling_mode: string | null
          hashtag_preference: string | null
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auto_publish_enabled?: boolean | null
          caption_preference?: string | null
          default_cta?: string | null
          default_platforms?: string[] | null
          default_post_times?: Json | null
          default_scheduling_mode?: string | null
          hashtag_preference?: string | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          auto_publish_enabled?: boolean | null
          caption_preference?: string | null
          default_cta?: string | null
          default_platforms?: string[] | null
          default_post_times?: Json | null
          default_scheduling_mode?: string | null
          hashtag_preference?: string | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "publishing_settings_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      publishing_templates: {
        Row: {
          caption_template: string | null
          created_at: string | null
          hashtag_set: string[] | null
          id: string
          name: string
          platforms: string[] | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          caption_template?: string | null
          created_at?: string | null
          hashtag_set?: string[] | null
          id?: string
          name: string
          platforms?: string[] | null
          user_id: string
        }
        Update: {
          caption_template?: string | null
          created_at?: string | null
          hashtag_set?: string[] | null
          id?: string
          name?: string
          platforms?: string[] | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "publishing_templates_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      reference_assets: {
        Row: {
          character_sheet_id: string | null
          created_at: string
          enabled: boolean
          filename: string
          id: string
          kind: string
          project_id: string | null
          storage_path: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          character_sheet_id?: string | null
          created_at?: string
          enabled?: boolean
          filename: string
          id?: string
          kind: string
          project_id?: string | null
          storage_path: string
          user_id: string
        }
        Update: {
          character_sheet_id?: string | null
          created_at?: string
          enabled?: boolean
          filename?: string
          id?: string
          kind?: string
          project_id?: string | null
          storage_path?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reference_assets_character_sheet_id_fkey"
            columns: ["character_sheet_id"]
            isOneToOne: false
            referencedRelation: "studio_character_sheets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reference_assets_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_inspiration_projects"
            referencedColumns: ["id"]
          },
        ]
      }
      research_reports: {
        Row: {
          created_at: string
          dna_report: Json | null
          error_message: string | null
          id: string
          is_saved: boolean
          last_progress_at: string
          limited_data: boolean
          limited_data_reason: string | null
          mode: string
          opportunity_score: number | null
          pending_attempt_id: string | null
          pending_charge_amount: number | null
          posts_analyzed: number | null
          raw_data: Json | null
          status: string
          subject: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dna_report?: Json | null
          error_message?: string | null
          id?: string
          is_saved?: boolean
          last_progress_at?: string
          limited_data?: boolean
          limited_data_reason?: string | null
          mode: string
          opportunity_score?: number | null
          pending_attempt_id?: string | null
          pending_charge_amount?: number | null
          posts_analyzed?: number | null
          raw_data?: Json | null
          status?: string
          subject: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          dna_report?: Json | null
          error_message?: string | null
          id?: string
          is_saved?: boolean
          last_progress_at?: string
          limited_data?: boolean
          limited_data_reason?: string | null
          mode?: string
          opportunity_score?: number | null
          pending_attempt_id?: string | null
          pending_charge_amount?: number | null
          posts_analyzed?: number | null
          raw_data?: Json | null
          status?: string
          subject?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      rights_confirmations: {
        Row: {
          analysis_id: string
          confirmed_at: string
          id: string
          ip: string | null
          mode: string
          source_account: string | null
          source_url: string | null
          statement_text: string
          statement_version: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          analysis_id: string
          confirmed_at?: string
          id?: string
          ip?: string | null
          mode: string
          source_account?: string | null
          source_url?: string | null
          statement_text: string
          statement_version: string
          user_id: string
        }
        Update: {
          analysis_id?: string
          confirmed_at?: string
          id?: string
          ip?: string | null
          mode?: string
          source_account?: string | null
          source_url?: string | null
          statement_text?: string
          statement_version?: string
          user_id?: string
        }
        Relationships: []
      }
      saved_projects: {
        Row: {
          analysis_id: string
          created_at: string | null
          id: string
          notes: string | null
          title: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          analysis_id: string
          created_at?: string | null
          id?: string
          notes?: string | null
          title?: string | null
          user_id: string
        }
        Update: {
          analysis_id?: string
          created_at?: string | null
          id?: string
          notes?: string | null
          title?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_projects_analysis_id_fkey"
            columns: ["analysis_id"]
            isOneToOne: false
            referencedRelation: "analyses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saved_projects_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      scene_attempts: {
        Row: {
          billed: number
          billing_balance: string
          created_at: string
          failure_reason: string | null
          frame: string
          gateway_job_id: string | null
          generate_audio: boolean
          id: string
          lease_until: string | null
          model: string
          operation: string
          outfit_fallback: boolean
          outfit_used: string | null
          project_id: string
          prompt_snapshot: string | null
          reference_ids: string[]
          refunded_at: string | null
          request_key: string
          resolution: string
          result_url: string | null
          scene_id: string
          scene_revision: number
          seconds: number
          status: string
          updated_at: string
          usage: Json | null
          user_id: string
          workspace_billed: number | null
          workspace_quote: number | null
        }
        ComputedFields: never
        Insert: {
          billed?: number
          billing_balance?: string
          created_at?: string
          failure_reason?: string | null
          frame?: string
          gateway_job_id?: string | null
          generate_audio?: boolean
          id?: string
          lease_until?: string | null
          model: string
          operation: string
          outfit_fallback?: boolean
          outfit_used?: string | null
          project_id: string
          prompt_snapshot?: string | null
          reference_ids?: string[]
          refunded_at?: string | null
          request_key: string
          resolution?: string
          result_url?: string | null
          scene_id: string
          scene_revision: number
          seconds?: number
          status?: string
          updated_at?: string
          usage?: Json | null
          user_id: string
          workspace_billed?: number | null
          workspace_quote?: number | null
        }
        Update: {
          billed?: number
          billing_balance?: string
          created_at?: string
          failure_reason?: string | null
          frame?: string
          gateway_job_id?: string | null
          generate_audio?: boolean
          id?: string
          lease_until?: string | null
          model?: string
          operation?: string
          outfit_fallback?: boolean
          outfit_used?: string | null
          project_id?: string
          prompt_snapshot?: string | null
          reference_ids?: string[]
          refunded_at?: string | null
          request_key?: string
          resolution?: string
          result_url?: string | null
          scene_id?: string
          scene_revision?: number
          seconds?: number
          status?: string
          updated_at?: string
          usage?: Json | null
          user_id?: string
          workspace_billed?: number | null
          workspace_quote?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "scene_attempts_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_inspiration_projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scene_attempts_scene_id_fkey"
            columns: ["scene_id"]
            isOneToOne: false
            referencedRelation: "storyboard_scenes"
            referencedColumns: ["id"]
          },
        ]
      }
      social_accounts: {
        Row: {
          connected_at: string | null
          connection_method: string
          created_at: string | null
          disconnected_at: string | null
          facebook_page_id: string | null
          facebook_page_name: string | null
          id: string
          is_connected: boolean | null
          last_validated_at: string | null
          last_validation_status: string | null
          linkedin_org_name: string | null
          linkedin_org_urn: string | null
          pinterest_default_board_id: string | null
          pinterest_default_board_name: string | null
          platform: string
          profile_display_name: string | null
          updated_at: string | null
          upload_post_username: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          connected_at?: string | null
          connection_method?: string
          created_at?: string | null
          disconnected_at?: string | null
          facebook_page_id?: string | null
          facebook_page_name?: string | null
          id?: string
          is_connected?: boolean | null
          last_validated_at?: string | null
          last_validation_status?: string | null
          linkedin_org_name?: string | null
          linkedin_org_urn?: string | null
          pinterest_default_board_id?: string | null
          pinterest_default_board_name?: string | null
          platform: string
          profile_display_name?: string | null
          updated_at?: string | null
          upload_post_username: string
          user_id: string
        }
        Update: {
          connected_at?: string | null
          connection_method?: string
          created_at?: string | null
          disconnected_at?: string | null
          facebook_page_id?: string | null
          facebook_page_name?: string | null
          id?: string
          is_connected?: boolean | null
          last_validated_at?: string | null
          last_validation_status?: string | null
          linkedin_org_name?: string | null
          linkedin_org_urn?: string | null
          pinterest_default_board_id?: string | null
          pinterest_default_board_name?: string | null
          platform?: string
          profile_display_name?: string | null
          updated_at?: string | null
          upload_post_username?: string
          user_id?: string
        }
        Relationships: []
      }
      storyboard_scenes: {
        Row: {
          action_objects: NonNullable<Json>
          approved_at: string | null
          approved_revision: number | null
          created_at: string
          duration: number
          end_approved_at: string | null
          end_still_path: string | null
          id: string
          look_check: Json | null
          look_correction: string | null
          motion_prompt: string
          object_checks: NonNullable<Json>
          project_id: string
          review_history: NonNullable<Json>
          revision: number
          scene_input: NonNullable<Json>
          scene_order: number
          selected_attempt_id: string | null
          status: string
          still_path: string | null
          still_prompt: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action_objects?: NonNullable<Json>
          approved_at?: string | null
          approved_revision?: number | null
          created_at?: string
          duration?: number
          end_approved_at?: string | null
          end_still_path?: string | null
          id?: string
          look_check?: Json | null
          look_correction?: string | null
          motion_prompt: string
          object_checks?: NonNullable<Json>
          project_id: string
          review_history?: NonNullable<Json>
          revision?: number
          scene_input?: NonNullable<Json>
          scene_order: number
          selected_attempt_id?: string | null
          status?: string
          still_path?: string | null
          still_prompt: string
          updated_at?: string
          user_id: string
        }
        Update: {
          action_objects?: NonNullable<Json>
          approved_at?: string | null
          approved_revision?: number | null
          created_at?: string
          duration?: number
          end_approved_at?: string | null
          end_still_path?: string | null
          id?: string
          look_check?: Json | null
          look_correction?: string | null
          motion_prompt?: string
          object_checks?: NonNullable<Json>
          project_id?: string
          review_history?: NonNullable<Json>
          revision?: number
          scene_input?: NonNullable<Json>
          scene_order?: number
          selected_attempt_id?: string | null
          status?: string
          still_path?: string | null
          still_prompt?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "storyboard_scenes_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_inspiration_projects"
            referencedColumns: ["id"]
          },
        ]
      }
      studio_character_sheets: {
        Row: {
          billed: number
          brief: NonNullable<Json>
          created_at: string
          failure_reason: string | null
          id: string
          instructions: string
          project_id: string
          reference_ids: string[]
          result_path: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          billed?: number
          brief: NonNullable<Json>
          created_at?: string
          failure_reason?: string | null
          id: string
          instructions?: string
          project_id: string
          reference_ids?: string[]
          result_path?: string | null
          status?: string
          user_id: string
        }
        Update: {
          billed?: number
          brief?: NonNullable<Json>
          created_at?: string
          failure_reason?: string | null
          id?: string
          instructions?: string
          project_id?: string
          reference_ids?: string[]
          result_path?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "studio_character_sheets_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "video_inspiration_projects"
            referencedColumns: ["id"]
          },
        ]
      }
      upload_post_profiles: {
        Row: {
          connect_page_visited: boolean | null
          created_at: string | null
          id: string
          last_jwt_expires_at: string | null
          last_jwt_generated_at: string | null
          profile_created_at_provider: string | null
          updated_at: string | null
          upload_post_username: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          connect_page_visited?: boolean | null
          created_at?: string | null
          id?: string
          last_jwt_expires_at?: string | null
          last_jwt_generated_at?: string | null
          profile_created_at_provider?: string | null
          updated_at?: string | null
          upload_post_username: string
          user_id: string
        }
        Update: {
          connect_page_visited?: boolean | null
          created_at?: string | null
          id?: string
          last_jwt_expires_at?: string | null
          last_jwt_generated_at?: string | null
          profile_created_at_provider?: string | null
          updated_at?: string | null
          upload_post_username?: string
          user_id?: string
        }
        Relationships: []
      }
      user_api_keys: {
        Row: {
          created_at: string | null
          encrypted_key: string
          id: string
          key_last_four: string | null
          last_validated_at: string | null
          last_validation_error: string | null
          metadata: Json | null
          provider: string
          status: string
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          encrypted_key: string
          id?: string
          key_last_four?: string | null
          last_validated_at?: string | null
          last_validation_error?: string | null
          metadata?: Json | null
          provider: string
          status?: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          encrypted_key?: string
          id?: string
          key_last_four?: string | null
          last_validated_at?: string | null
          last_validation_error?: string | null
          metadata?: Json | null
          provider?: string
          status?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_api_keys_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_preferences: {
        Row: {
          default_caption_style: string | null
          default_language: string | null
          default_platform: string | null
          default_reel_style: string | null
          default_voice_id: string | null
          theme: string | null
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          default_caption_style?: string | null
          default_language?: string | null
          default_platform?: string | null
          default_reel_style?: string | null
          default_voice_id?: string | null
          theme?: string | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          default_caption_style?: string | null
          default_language?: string | null
          default_platform?: string | null
          default_reel_style?: string | null
          default_voice_id?: string | null
          theme?: string | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_preferences_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      video_credit_ledger: {
        Row: {
          attempt_id: string | null
          created_at: string
          delta: number
          id: string
          idempotency_key: string
          reason: string
          related_entity_id: string | null
          related_entity_type: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempt_id?: string | null
          created_at?: string
          delta: number
          id?: string
          idempotency_key: string
          reason: string
          related_entity_id?: string | null
          related_entity_type?: string | null
          user_id: string
        }
        Update: {
          attempt_id?: string | null
          created_at?: string
          delta?: number
          id?: string
          idempotency_key?: string
          reason?: string
          related_entity_id?: string | null
          related_entity_type?: string | null
          user_id?: string
        }
        Relationships: []
      }
      video_inspiration_projects: {
        Row: {
          analysis_id: string | null
          animation_queue: NonNullable<Json>
          aspect_ratio: string
          audio_observations: NonNullable<Json>
          created_at: string
          id: string
          observation_notes: NonNullable<Json>
          pause_reason: string | null
          review_settings: NonNullable<Json>
          status: string
          title: string
          updated_at: string
          user_id: string
          visual_observations: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          analysis_id?: string | null
          animation_queue?: NonNullable<Json>
          aspect_ratio?: string
          audio_observations?: NonNullable<Json>
          created_at?: string
          id?: string
          observation_notes?: NonNullable<Json>
          pause_reason?: string | null
          review_settings?: NonNullable<Json>
          status?: string
          title?: string
          updated_at?: string
          user_id: string
          visual_observations?: NonNullable<Json>
        }
        Update: {
          analysis_id?: string | null
          animation_queue?: NonNullable<Json>
          aspect_ratio?: string
          audio_observations?: NonNullable<Json>
          created_at?: string
          id?: string
          observation_notes?: NonNullable<Json>
          pause_reason?: string | null
          review_settings?: NonNullable<Json>
          status?: string
          title?: string
          updated_at?: string
          user_id?: string
          visual_observations?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "video_inspiration_projects_analysis_id_fkey"
            columns: ["analysis_id"]
            isOneToOne: false
            referencedRelation: "analyses"
            referencedColumns: ["id"]
          },
        ]
      }
      webhook_events: {
        Row: {
          event_type: string
          id: string
          job_id: string | null
          processed: boolean | null
          processed_at: string | null
          processing_error: string | null
          provider_event_id: string | null
          raw_payload: NonNullable<Json>
          received_at: string | null
        }
        ComputedFields: never
        Insert: {
          event_type: string
          id?: string
          job_id?: string | null
          processed?: boolean | null
          processed_at?: string | null
          processing_error?: string | null
          provider_event_id?: string | null
          raw_payload: NonNullable<Json>
          received_at?: string | null
        }
        Update: {
          event_type?: string
          id?: string
          job_id?: string | null
          processed?: boolean | null
          processed_at?: string | null
          processing_error?: string | null
          provider_event_id?: string | null
          raw_payload?: NonNullable<Json>
          received_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "webhook_events_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "publishing_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      arm_inspiration_collector: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      claim_assembly_job: {
        Args: {
          p_billed: number
          p_environment: string
          p_input: Json
          p_project: string
          p_request: string
          p_snapshot: Json
          p_usd: number
          p_user: string
        }
        Returns: Json
      }
      claim_copy_run: {
        Args: {
          p_action: string
          p_analysis_id?: string
          p_cache_key: string
          p_project_id?: string
          p_user_id: string
        }
        Returns: Json
      }
      claim_film_audio: {
        Args: {
          p_billed: number
          p_input: Json
          p_kind: string
          p_project: string
          p_request: string
          p_usd: number
          p_user: string
        }
        Returns: Json
      }
      claim_film_narration: {
        Args: {
          p_billed: number
          p_project: string
          p_request: string
          p_script: string
          p_usd: number
          p_user: string
          p_voice: string
        }
        Returns: Json
      }
      claim_inspiration_attempt: {
        Args: {
          p_billed: number
          p_model: string
          p_operation: string
          p_references?: string[]
          p_request: string
          p_scene: string
          p_user: string
          p_workspace: number
        }
        Returns: Json
      }
      claim_inspiration_collector: {
        Args: { p_token: string }
        Returns: boolean
      }
      credit_balance: {
        Args: { p_kind?: string; p_user_id: string }
        Returns: number
      }
      debit_credits: {
        Args: {
          p_amount: number
          p_attempt_id?: string
          p_entity_id?: string
          p_entity_type?: string
          p_reason: string
          p_user_id: string
        }
        Returns: Json
      }
      debit_video_credits: {
        Args: {
          p_amount: number
          p_attempt: string
          p_entity: string
          p_kind: string
          p_user: string
        }
        Returns: Json
      }
      ensure_plan_trial: { Args: { p_user: string }; Returns: boolean }
      fail_assembly_job: {
        Args: { p_job: string; p_reason: string }
        Returns: undefined
      }
      fail_claimed_assembly_job: {
        Args: { p_job: string; p_reason: string }
        Returns: undefined
      }
      fail_film_audio: {
        Args: { p_attempt: string; p_reason: string }
        Returns: undefined
      }
      fail_film_narration: {
        Args: { p_attempt: string; p_reason: string }
        Returns: undefined
      }
      fail_inspiration_attempt: {
        Args: { p_attempt: string; p_reason: string }
        Returns: undefined
      }
      finish_inspiration_collector: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      grant_credits: {
        Args: {
          p_amount: number
          p_expires_at?: string
          p_kind: string
          p_reason: string
          p_user_id: string
        }
        Returns: string
      }
      grant_video_credits: {
        Args: { p_amount: number; p_purchase_key: string; p_user: string }
        Returns: undefined
      }
      grant_video_credits_keyed: {
        Args: {
          p_amount: number
          p_key: string
          p_reason: string
          p_user: string
        }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      inspiration_collector_has_work: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      prefill_inspiration_storyboard: {
        Args: { p_project: string; p_scenes: Json; p_user: string }
        Returns: number
      }
      refund_credits: {
        Args: {
          p_amount: number
          p_attempt_id?: string
          p_entity_id: string
          p_entity_type: string
          p_user_id: string
        }
        Returns: Json
      }
      refund_video_credits: {
        Args: {
          p_attempt: string
          p_entity: string
          p_kind: string
          p_user: string
        }
        Returns: Json
      }
      replace_inspiration_storyboard: {
        Args: { p_project: string; p_scenes: Json; p_user: string }
        Returns: number
      }
      save_film_shot_review: {
        Args: {
          p_attempt?: string
          p_instruction?: string
          p_scene: string
          p_user: string
        }
        Returns: undefined
      }
      sweep_film_audio: { Args: { p_user: string }; Returns: number }
      sweep_inspiration_stills: { Args: { p_user: string }; Returns: number }
      sweep_stale_analyses: { Args: { p_user_id?: string }; Returns: Json }
      sweep_stale_copy_runs: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      sweep_stale_research_reports: {
        Args: { p_user_id?: string }
        Returns: Json
      }
      video_credit_balance: { Args: { p_user: string }; Returns: number }
    }
    Enums: {
      app_role: "admin" | "user"
      plan_type: "free" | "creator" | "pro" | "agency" | "trial"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "user"],
      plan_type: ["free", "creator", "pro", "agency", "trial"],
    },
  },
} as const
