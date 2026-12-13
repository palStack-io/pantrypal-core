-- Schema of a pantryPal Core 5b2c26f install after first start (pg_dump --schema-only --no-owner
-- --no-privileges of a fresh stack, 2026-12-12; psql meta-commands removed). Used by the upgrade tests:
-- load it, add rows_5b2c26f.sql, run the services' start-up migrations, check nothing is lost.
--
-- PostgreSQL database dump
--


-- Dumped from database version 15.20
-- Dumped by pg_dump version 15.20

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: api_keys; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.api_keys (
    id character varying(36) NOT NULL,
    key_hash character varying(255) NOT NULL,
    name character varying(255) NOT NULL,
    description text,
    created_at timestamp without time zone NOT NULL,
    last_used_at timestamp without time zone,
    expires_at timestamp without time zone,
    is_active boolean NOT NULL,
    is_read_only boolean NOT NULL,
    user_id character varying(36)
);


--
-- Name: categories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.categories (
    id integer NOT NULL,
    name character varying NOT NULL,
    emoji character varying,
    sort_order integer,
    user_defined boolean
);


--
-- Name: categories_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.categories_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: categories_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.categories_id_seq OWNED BY public.categories.id;


--
-- Name: category_overrides; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.category_overrides (
    id character varying(36) NOT NULL,
    user_id character varying(36) NOT NULL,
    key character varying(500) NOT NULL,
    category character varying(255) NOT NULL,
    updated_at timestamp without time zone NOT NULL
);


--
-- Name: email_verification_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.email_verification_tokens (
    id character varying(36) NOT NULL,
    user_id character varying(36) NOT NULL,
    token character varying(255) NOT NULL,
    created_at timestamp without time zone NOT NULL,
    expires_at timestamp without time zone NOT NULL,
    used boolean NOT NULL
);


--
-- Name: items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.items (
    id integer NOT NULL,
    barcode character varying,
    name character varying NOT NULL,
    brand character varying,
    image_url character varying,
    category character varying,
    location character varying,
    quantity integer,
    expiry_date date,
    notes character varying,
    manually_added boolean,
    qr_label_generated boolean,
    added_date timestamp without time zone,
    updated_date timestamp without time zone
);


--
-- Name: items_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.items_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: items_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.items_id_seq OWNED BY public.items.id;


--
-- Name: locations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.locations (
    id integer NOT NULL,
    name character varying NOT NULL,
    emoji character varying
);


--
-- Name: locations_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.locations_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: locations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.locations_id_seq OWNED BY public.locations.id;


--
-- Name: lookup_cache; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.lookup_cache (
    barcode character varying NOT NULL,
    product_data character varying NOT NULL,
    cached_at timestamp without time zone NOT NULL,
    expires_at timestamp without time zone NOT NULL
);


--
-- Name: meal_plan_entries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.meal_plan_entries (
    id character varying(36) NOT NULL,
    plan_date date NOT NULL,
    slot character varying(20) NOT NULL,
    recipe_id character varying(36),
    title character varying(255) NOT NULL,
    servings integer,
    notes text,
    source character varying(20) NOT NULL,
    created_by_user_id character varying(36),
    cooked_at timestamp without time zone,
    created_at timestamp without time zone NOT NULL,
    updated_at timestamp without time zone NOT NULL
);


--
-- Name: notification_preferences; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notification_preferences (
    id character varying(36) NOT NULL,
    user_id character varying(36) NOT NULL,
    notify_expired boolean NOT NULL,
    notify_tomorrow boolean NOT NULL,
    notify_soon boolean NOT NULL,
    notify_reminder boolean NOT NULL,
    notification_time character varying(5) NOT NULL,
    warning_threshold integer NOT NULL,
    critical_threshold integer NOT NULL,
    created_at timestamp without time zone NOT NULL,
    updated_at timestamp without time zone NOT NULL
);


--
-- Name: oidc_connections; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.oidc_connections (
    id character varying(36) NOT NULL,
    user_id character varying(36) NOT NULL,
    provider character varying(50) NOT NULL,
    provider_user_id character varying(255) NOT NULL,
    email character varying(255),
    created_at timestamp without time zone NOT NULL,
    last_login_at timestamp without time zone
);


--
-- Name: password_reset_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.password_reset_tokens (
    id character varying(36) NOT NULL,
    user_id character varying(36) NOT NULL,
    token character varying(255) NOT NULL,
    created_at timestamp without time zone NOT NULL,
    expires_at timestamp without time zone NOT NULL,
    used boolean NOT NULL
);


--
-- Name: product_images; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.product_images (
    id character varying(36) NOT NULL,
    barcode character varying(100) NOT NULL,
    bucket_name character varying(100) NOT NULL,
    object_name character varying(500) NOT NULL,
    file_size integer,
    width integer,
    height integer,
    mime_type character varying(100),
    source character varying(50),
    original_url character varying(500),
    downloaded_at timestamp without time zone,
    last_accessed timestamp without time zone,
    access_count integer
);


--
-- Name: recipe_images; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.recipe_images (
    id character varying(36) NOT NULL,
    recipe_id character varying(36) NOT NULL,
    bucket_name character varying(100) NOT NULL,
    object_name character varying(500) NOT NULL,
    file_size integer,
    width integer,
    height integer,
    mime_type character varying(100),
    source character varying(50),
    original_url character varying(500),
    downloaded_at timestamp without time zone
);


--
-- Name: recipe_integrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.recipe_integrations (
    id character varying(36) NOT NULL,
    provider character varying(50) NOT NULL,
    server_url character varying(255),
    api_token_encrypted text,
    enabled boolean,
    auto_sync boolean,
    sync_frequency integer,
    import_images boolean,
    last_sync timestamp without time zone,
    total_recipes_imported integer,
    configured_by_user_id character varying(36),
    created_at timestamp without time zone,
    updated_at timestamp without time zone
);


--
-- Name: recipes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.recipes (
    id character varying(36) NOT NULL,
    imported_by_user_id character varying(36),
    external_provider character varying(50),
    external_id character varying(255),
    external_url character varying(500),
    name character varying(255) NOT NULL,
    description text,
    ingredients json NOT NULL,
    instructions json,
    prep_time integer,
    cook_time integer,
    total_time integer,
    servings integer,
    difficulty character varying(50),
    cuisine character varying(100),
    tags json,
    category json,
    image_url character varying(500),
    image_bucket character varying(100),
    image_object_name character varying(500),
    created_at timestamp without time zone,
    updated_at timestamp without time zone,
    imported_at timestamp without time zone,
    last_synced timestamp without time zone
);


--
-- Name: releases; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.releases (
    id integer NOT NULL,
    version character varying(50) NOT NULL,
    title character varying(255),
    items jsonb DEFAULT '[]'::jsonb NOT NULL,
    published_at timestamp without time zone DEFAULT now() NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: releases_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.releases_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: releases_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.releases_id_seq OWNED BY public.releases.id;


--
-- Name: sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sessions (
    id character varying(36) NOT NULL,
    user_id character varying(36) NOT NULL,
    session_token character varying(255) NOT NULL,
    created_at timestamp without time zone NOT NULL,
    expires_at timestamp without time zone NOT NULL,
    last_used_at timestamp without time zone NOT NULL,
    ip_address character varying(45),
    user_agent text
);


--
-- Name: shopping_list; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.shopping_list (
    id integer NOT NULL,
    name character varying NOT NULL,
    brand character varying,
    category character varying,
    quantity integer,
    notes character varying,
    checked boolean,
    inventory_item_id integer,
    added_date timestamp without time zone,
    updated_date timestamp without time zone,
    checked_date timestamp without time zone
);


--
-- Name: shopping_list_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.shopping_list_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: shopping_list_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.shopping_list_id_seq OWNED BY public.shopping_list.id;


--
-- Name: user_images; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_images (
    id character varying(36) NOT NULL,
    user_id character varying(36) NOT NULL,
    item_id character varying(36),
    bucket_name character varying(100) NOT NULL,
    object_name character varying(500) NOT NULL,
    file_size integer,
    width integer,
    height integer,
    mime_type character varying(100),
    uploaded_at timestamp without time zone
);


--
-- Name: user_recipe_preferences; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_recipe_preferences (
    id character varying(36) NOT NULL,
    user_id character varying(36) NOT NULL,
    recipe_id character varying(36) NOT NULL,
    favorite boolean,
    notes text,
    times_cooked integer,
    last_cooked timestamp without time zone,
    match_percentage numeric(5,2),
    uses_expiring_items boolean,
    expiring_ingredient_count integer,
    available_ingredient_count integer,
    missing_ingredient_count integer,
    missing_ingredients json,
    expiring_ingredients json,
    created_at timestamp without time zone,
    updated_at timestamp without time zone
);


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id character varying(36) NOT NULL,
    username character varying(255) NOT NULL,
    password_hash character varying(255) NOT NULL,
    email character varying(255),
    full_name character varying(255),
    is_active boolean NOT NULL,
    is_admin boolean NOT NULL,
    is_demo boolean NOT NULL,
    email_verified boolean NOT NULL,
    onboarding_done boolean NOT NULL,
    timezone character varying(100),
    created_at timestamp without time zone NOT NULL,
    last_login_at timestamp without time zone
);


--
-- Name: categories id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categories ALTER COLUMN id SET DEFAULT nextval('public.categories_id_seq'::regclass);


--
-- Name: items id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.items ALTER COLUMN id SET DEFAULT nextval('public.items_id_seq'::regclass);


--
-- Name: locations id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.locations ALTER COLUMN id SET DEFAULT nextval('public.locations_id_seq'::regclass);


--
-- Name: releases id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.releases ALTER COLUMN id SET DEFAULT nextval('public.releases_id_seq'::regclass);


--
-- Name: shopping_list id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shopping_list ALTER COLUMN id SET DEFAULT nextval('public.shopping_list_id_seq'::regclass);


--
-- Name: api_keys api_keys_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.api_keys
    ADD CONSTRAINT api_keys_pkey PRIMARY KEY (id);


--
-- Name: categories categories_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_name_key UNIQUE (name);


--
-- Name: categories categories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_pkey PRIMARY KEY (id);


--
-- Name: category_overrides category_overrides_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.category_overrides
    ADD CONSTRAINT category_overrides_pkey PRIMARY KEY (id);


--
-- Name: email_verification_tokens email_verification_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_verification_tokens
    ADD CONSTRAINT email_verification_tokens_pkey PRIMARY KEY (id);


--
-- Name: items items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.items
    ADD CONSTRAINT items_pkey PRIMARY KEY (id);


--
-- Name: locations locations_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.locations
    ADD CONSTRAINT locations_name_key UNIQUE (name);


--
-- Name: locations locations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.locations
    ADD CONSTRAINT locations_pkey PRIMARY KEY (id);


--
-- Name: lookup_cache lookup_cache_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lookup_cache
    ADD CONSTRAINT lookup_cache_pkey PRIMARY KEY (barcode);


--
-- Name: meal_plan_entries meal_plan_entries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.meal_plan_entries
    ADD CONSTRAINT meal_plan_entries_pkey PRIMARY KEY (id);


--
-- Name: notification_preferences notification_preferences_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_preferences
    ADD CONSTRAINT notification_preferences_pkey PRIMARY KEY (id);


--
-- Name: oidc_connections oidc_connections_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oidc_connections
    ADD CONSTRAINT oidc_connections_pkey PRIMARY KEY (id);


--
-- Name: password_reset_tokens password_reset_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.password_reset_tokens
    ADD CONSTRAINT password_reset_tokens_pkey PRIMARY KEY (id);


--
-- Name: product_images product_images_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_images
    ADD CONSTRAINT product_images_pkey PRIMARY KEY (id);


--
-- Name: recipe_images recipe_images_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recipe_images
    ADD CONSTRAINT recipe_images_pkey PRIMARY KEY (id);


--
-- Name: recipe_integrations recipe_integrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recipe_integrations
    ADD CONSTRAINT recipe_integrations_pkey PRIMARY KEY (id);


--
-- Name: recipe_integrations recipe_integrations_provider_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recipe_integrations
    ADD CONSTRAINT recipe_integrations_provider_key UNIQUE (provider);


--
-- Name: recipes recipes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recipes
    ADD CONSTRAINT recipes_pkey PRIMARY KEY (id);


--
-- Name: releases releases_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.releases
    ADD CONSTRAINT releases_pkey PRIMARY KEY (id);


--
-- Name: releases releases_version_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.releases
    ADD CONSTRAINT releases_version_key UNIQUE (version);


--
-- Name: sessions sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_pkey PRIMARY KEY (id);


--
-- Name: shopping_list shopping_list_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shopping_list
    ADD CONSTRAINT shopping_list_pkey PRIMARY KEY (id);


--
-- Name: recipes uq_external_recipe; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recipes
    ADD CONSTRAINT uq_external_recipe UNIQUE (external_provider, external_id);


--
-- Name: oidc_connections uq_provider_user; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oidc_connections
    ADD CONSTRAINT uq_provider_user UNIQUE (provider, provider_user_id);


--
-- Name: recipe_images uq_recipe_image; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recipe_images
    ADD CONSTRAINT uq_recipe_image UNIQUE (recipe_id);


--
-- Name: category_overrides uq_user_category_override; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.category_overrides
    ADD CONSTRAINT uq_user_category_override UNIQUE (user_id, key);


--
-- Name: user_images uq_user_item; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_images
    ADD CONSTRAINT uq_user_item UNIQUE (user_id, item_id);


--
-- Name: user_recipe_preferences uq_user_recipe_preference; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_recipe_preferences
    ADD CONSTRAINT uq_user_recipe_preference UNIQUE (user_id, recipe_id);


--
-- Name: user_images user_images_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_images
    ADD CONSTRAINT user_images_pkey PRIMARY KEY (id);


--
-- Name: user_recipe_preferences user_recipe_preferences_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_recipe_preferences
    ADD CONSTRAINT user_recipe_preferences_pkey PRIMARY KEY (id);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: idx_category_overrides_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_category_overrides_user ON public.category_overrides USING btree (user_id);


--
-- Name: idx_meal_plan_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_meal_plan_date ON public.meal_plan_entries USING btree (plan_date);


--
-- Name: idx_recipe_images_recipe; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_recipe_images_recipe ON public.recipe_images USING btree (recipe_id);


--
-- Name: idx_recipes_external; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_recipes_external ON public.recipes USING btree (external_provider, external_id);


--
-- Name: idx_recipes_name; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_recipes_name ON public.recipes USING btree (name);


--
-- Name: idx_user_images_item; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_images_item ON public.user_images USING btree (item_id);


--
-- Name: idx_user_images_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_images_user ON public.user_images USING btree (user_id);


--
-- Name: idx_user_recipe_prefs_favorite; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_recipe_prefs_favorite ON public.user_recipe_preferences USING btree (user_id, favorite);


--
-- Name: idx_user_recipe_prefs_match; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_recipe_prefs_match ON public.user_recipe_preferences USING btree (user_id, match_percentage);


--
-- Name: idx_user_recipe_prefs_recipe; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_recipe_prefs_recipe ON public.user_recipe_preferences USING btree (recipe_id);


--
-- Name: idx_user_recipe_prefs_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_recipe_prefs_user ON public.user_recipe_preferences USING btree (user_id);


--
-- Name: ix_api_keys_key_hash; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ix_api_keys_key_hash ON public.api_keys USING btree (key_hash);


--
-- Name: ix_api_keys_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_api_keys_user_id ON public.api_keys USING btree (user_id);


--
-- Name: ix_categories_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_categories_id ON public.categories USING btree (id);


--
-- Name: ix_email_verification_tokens_token; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ix_email_verification_tokens_token ON public.email_verification_tokens USING btree (token);


--
-- Name: ix_items_barcode; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_items_barcode ON public.items USING btree (barcode);


--
-- Name: ix_items_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_items_id ON public.items USING btree (id);


--
-- Name: ix_locations_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_locations_id ON public.locations USING btree (id);


--
-- Name: ix_lookup_cache_barcode; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_lookup_cache_barcode ON public.lookup_cache USING btree (barcode);


--
-- Name: ix_notification_preferences_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ix_notification_preferences_user_id ON public.notification_preferences USING btree (user_id);


--
-- Name: ix_password_reset_tokens_token; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ix_password_reset_tokens_token ON public.password_reset_tokens USING btree (token);


--
-- Name: ix_product_images_barcode; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ix_product_images_barcode ON public.product_images USING btree (barcode);


--
-- Name: ix_sessions_session_token; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ix_sessions_session_token ON public.sessions USING btree (session_token);


--
-- Name: ix_shopping_list_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_shopping_list_id ON public.shopping_list USING btree (id);


--
-- Name: ix_users_email; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ix_users_email ON public.users USING btree (email);


--
-- Name: ix_users_username; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ix_users_username ON public.users USING btree (username);


--
-- Name: api_keys api_keys_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.api_keys
    ADD CONSTRAINT api_keys_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: category_overrides category_overrides_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.category_overrides
    ADD CONSTRAINT category_overrides_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: email_verification_tokens email_verification_tokens_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_verification_tokens
    ADD CONSTRAINT email_verification_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: meal_plan_entries meal_plan_entries_created_by_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.meal_plan_entries
    ADD CONSTRAINT meal_plan_entries_created_by_user_id_fkey FOREIGN KEY (created_by_user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: meal_plan_entries meal_plan_entries_recipe_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.meal_plan_entries
    ADD CONSTRAINT meal_plan_entries_recipe_id_fkey FOREIGN KEY (recipe_id) REFERENCES public.recipes(id) ON DELETE SET NULL;


--
-- Name: notification_preferences notification_preferences_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_preferences
    ADD CONSTRAINT notification_preferences_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: oidc_connections oidc_connections_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oidc_connections
    ADD CONSTRAINT oidc_connections_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: password_reset_tokens password_reset_tokens_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.password_reset_tokens
    ADD CONSTRAINT password_reset_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: recipe_images recipe_images_recipe_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recipe_images
    ADD CONSTRAINT recipe_images_recipe_id_fkey FOREIGN KEY (recipe_id) REFERENCES public.recipes(id) ON DELETE CASCADE;


--
-- Name: recipe_integrations recipe_integrations_configured_by_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recipe_integrations
    ADD CONSTRAINT recipe_integrations_configured_by_user_id_fkey FOREIGN KEY (configured_by_user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: recipes recipes_imported_by_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recipes
    ADD CONSTRAINT recipes_imported_by_user_id_fkey FOREIGN KEY (imported_by_user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: sessions sessions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: user_images user_images_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_images
    ADD CONSTRAINT user_images_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: user_recipe_preferences user_recipe_preferences_recipe_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_recipe_preferences
    ADD CONSTRAINT user_recipe_preferences_recipe_id_fkey FOREIGN KEY (recipe_id) REFERENCES public.recipes(id) ON DELETE CASCADE;


--
-- Name: user_recipe_preferences user_recipe_preferences_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_recipe_preferences
    ADD CONSTRAINT user_recipe_preferences_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--


