"""
SQLAlchemy ORM Models for PantryPal
PostgreSQL database models with full offline recipe support
"""
from sqlalchemy import (
    Column, Integer, String, DateTime, Boolean, Date, Text,
    ForeignKey, DECIMAL, JSON, UniqueConstraint, Index, LargeBinary, BigInteger
)
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import relationship
from datetime import datetime
import uuid

Base = declarative_base()


def generate_uuid():
    """Generate UUID as string"""
    return str(uuid.uuid4())


# ============================================
# USER MANAGEMENT
# ============================================

class User(Base):
    __tablename__ = "users"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    username = Column(String(255), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    email = Column(String(255), unique=True, index=True)
    full_name = Column(String(255))

    is_active = Column(Boolean, default=True, nullable=False)
    is_admin = Column(Boolean, default=False, nullable=False)
    is_demo = Column(Boolean, default=False, nullable=False)  # Demo accounts have restrictions
    email_verified = Column(Boolean, default=False, nullable=False)
    onboarding_done = Column(Boolean, default=False, nullable=False)
    timezone = Column(String(100), nullable=True)

    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    last_login_at = Column(DateTime)

    # Relationships
    sessions = relationship("Session", back_populates="user", cascade="all, delete-orphan")
    oidc_connections = relationship("OIDCConnection", back_populates="user", cascade="all, delete-orphan")
    user_images = relationship("UserImage", back_populates="user", cascade="all, delete-orphan")
    recipe_preferences = relationship("UserRecipePreference", back_populates="user", cascade="all, delete-orphan")
    imported_recipes = relationship("Recipe", back_populates="imported_by_user", foreign_keys="Recipe.imported_by_user_id")


class Session(Base):
    __tablename__ = "sessions"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    session_token = Column(String(255), unique=True, nullable=False, index=True)

    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    expires_at = Column(DateTime, nullable=False)
    last_used_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    ip_address = Column(String(45))
    user_agent = Column(Text)

    # Relationships
    user = relationship("User", back_populates="sessions")


class APIKey(Base):
    __tablename__ = "api_keys"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    key_hash = Column(String(255), unique=True, nullable=False, index=True)
    name = Column(String(255), nullable=False)
    description = Column(Text)

    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    last_used_at = Column(DateTime)
    expires_at = Column(DateTime)
    is_active = Column(Boolean, default=True, nullable=False)
    is_read_only = Column(Boolean, default=False, nullable=False)
    # The account that made the key. Keys made before owners were recorded have none; only an admin manages those.
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)


class PasswordResetToken(Base):
    __tablename__ = "password_reset_tokens"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    token = Column(String(255), unique=True, nullable=False, index=True)

    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    expires_at = Column(DateTime, nullable=False)
    used = Column(Boolean, default=False, nullable=False)


class EmailVerificationToken(Base):
    __tablename__ = "email_verification_tokens"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    token = Column(String(255), unique=True, nullable=False, index=True)

    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    expires_at = Column(DateTime, nullable=False)
    used = Column(Boolean, default=False, nullable=False)


class OIDCConnection(Base):
    __tablename__ = "oidc_connections"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    provider = Column(String(50), default="oidc", nullable=False)
    provider_user_id = Column(String(255), nullable=False)
    email = Column(String(255))

    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    last_login_at = Column(DateTime)

    # Relationships
    user = relationship("User", back_populates="oidc_connections")

    __table_args__ = (
        UniqueConstraint('provider', 'provider_user_id', name='uq_provider_user'),
    )


# ============================================
# IMAGE STORAGE (local filesystem)
# ============================================

class ProductImage(Base):
    """Shared product images from Open Food Facts, UPCitemDB, etc."""
    __tablename__ = "product_images"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    barcode = Column(String(100), unique=True, nullable=False, index=True)

    # Local file storage
    bucket_name = Column(String(100), default="products", nullable=False)
    object_name = Column(String(500), nullable=False)

    # Metadata
    file_size = Column(Integer)
    width = Column(Integer)
    height = Column(Integer)
    mime_type = Column(String(100), default="image/webp")

    # Source
    source = Column(String(50))  # 'openfoodfacts', 'upcitemdb'
    original_url = Column(String(500))

    # Usage tracking
    downloaded_at = Column(DateTime, default=datetime.utcnow)
    last_accessed = Column(DateTime)
    access_count = Column(Integer, default=0)


class UserImage(Base):
    """User custom images (personal uploads)"""
    __tablename__ = "user_images"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    item_id = Column(String(36))  # Reference to inventory item (external system)

    # Local file storage
    bucket_name = Column(String(100), default="users", nullable=False)
    object_name = Column(String(500), nullable=False)

    # Metadata
    file_size = Column(Integer)
    width = Column(Integer)
    height = Column(Integer)
    mime_type = Column(String(100), default="image/webp")

    uploaded_at = Column(DateTime, default=datetime.utcnow)

    # Relationships
    user = relationship("User", back_populates="user_images")

    __table_args__ = (
        UniqueConstraint('user_id', 'item_id', name='uq_user_item'),
        Index('idx_user_images_user', 'user_id'),
        Index('idx_user_images_item', 'item_id'),
    )


class RecipeImage(Base):
    """Recipe images stored on local disk (shared with recipes)"""
    __tablename__ = "recipe_images"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    recipe_id = Column(String(36), ForeignKey("recipes.id", ondelete="CASCADE"), nullable=False)

    # Local file storage
    bucket_name = Column(String(100), default="recipes", nullable=False)
    object_name = Column(String(500), nullable=False)

    # Metadata
    file_size = Column(Integer)
    width = Column(Integer)
    height = Column(Integer)
    mime_type = Column(String(100), default="image/webp")

    # Source tracking
    source = Column(String(50))  # 'mealie', 'tandoor', 'upload'
    original_url = Column(String(500))

    downloaded_at = Column(DateTime, default=datetime.utcnow)

    __table_args__ = (
        UniqueConstraint('recipe_id', name='uq_recipe_image'),
        Index('idx_recipe_images_recipe', 'recipe_id'),
    )


# ============================================
# RECIPE INTEGRATION
# ============================================

class RecipeIntegration(Base):
    """Household-level recipe integration settings (Mealie/Tandoor) - one per provider"""
    __tablename__ = "recipe_integrations"

    id = Column(String(36), primary_key=True, default=generate_uuid)

    provider = Column(String(50), unique=True, nullable=False)  # 'mealie', 'tandoor' - one integration per provider
    server_url = Column(String(255))
    api_token_encrypted = Column(Text)
    enabled = Column(Boolean, default=True)

    # Import settings
    auto_sync = Column(Boolean, default=False)
    sync_frequency = Column(Integer, default=86400)  # seconds (24 hours)
    import_images = Column(Boolean, default=True)

    # Sync tracking
    last_sync = Column(DateTime)
    total_recipes_imported = Column(Integer, default=0)

    # Audit: who configured this integration
    configured_by_user_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class Recipe(Base):
    """Shared recipes for the household (any user can view/delete)"""
    __tablename__ = "recipes"

    id = Column(String(36), primary_key=True, default=generate_uuid)

    # Audit: who imported this recipe (nullable for audit purposes)
    imported_by_user_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    # External source tracking (optional)
    external_provider = Column(String(50))  # 'mealie', 'tandoor', 'manual', null
    external_id = Column(String(255))
    external_url = Column(String(500))

    # Recipe data (shared across household)
    name = Column(String(255), nullable=False)
    description = Column(Text)
    ingredients = Column(JSON, nullable=False)  # List of ingredient dicts
    instructions = Column(JSON)  # List of instruction dicts

    # Metadata
    prep_time = Column(Integer)  # minutes
    cook_time = Column(Integer)  # minutes
    total_time = Column(Integer)  # minutes
    servings = Column(Integer, default=4)
    difficulty = Column(String(50))  # 'Easy', 'Medium', 'Hard'
    cuisine = Column(String(100))
    tags = Column(JSON)  # List of tags
    category = Column(JSON)  # List of categories

    # Images (stored on local disk)
    image_url = Column(String(500))  # API URL: /api/images/recipe/{recipe_id}
    image_bucket = Column(String(100))
    image_object_name = Column(String(500))

    # Timestamps
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    # Where it came from and what the page said (catch-up Task 7): 'manual' | 'url_import' | 'mealie' | 'tandoor'.
    source = Column(String(50))
    nutrition = Column(JSON, nullable=True)  # {calories, protein_g, carbs_g, fat_g, fiber_g}, from an imported page
    author = Column(String(255), nullable=True)      # an imported page's byline
    site_name = Column(String(255), nullable=True)   # an imported page's site
    # Ingredients normalised once on save, so matching against the pantry need not redo it per request.
    normalized_ingredients = Column(JSON, nullable=True)
    normalized_ingredient_names = Column(JSON, nullable=True)
    imported_at = Column(DateTime)
    last_synced = Column(DateTime)

    # Relationships
    imported_by_user = relationship("User", back_populates="imported_recipes", foreign_keys=[imported_by_user_id])
    user_preferences = relationship("UserRecipePreference", back_populates="recipe", cascade="all, delete-orphan")

    __table_args__ = (
        # Unique constraint: one recipe per external_provider + external_id combination
        UniqueConstraint('external_provider', 'external_id', name='uq_external_recipe'),
        Index('idx_recipes_external', 'external_provider', 'external_id'),
        Index('idx_recipes_name', 'name'),
    )

    def to_dict(self, user_prefs=None):
        """Convert recipe to dictionary, optionally with user preferences"""
        result = {
            'id': self.id,
            'name': self.name,
            'description': self.description,
            'ingredients': self.ingredients,
            'instructions': self.instructions,
            'prep_time': self.prep_time,
            'cook_time': self.cook_time,
            'total_time': self.total_time,
            'servings': self.servings,
            'difficulty': self.difficulty,
            'cuisine': self.cuisine,
            'tags': self.tags,
            'category': self.category,
            'image_url': self.image_url,
            'created_at': self.created_at.isoformat() if self.created_at else None,
            'updated_at': self.updated_at.isoformat() if self.updated_at else None,
            'imported_at': self.imported_at.isoformat() if self.imported_at else None,
            'external_provider': self.external_provider,
            'external_url': self.external_url,
            'source': self.source,
            'nutrition': self.nutrition,
            'author': self.author,
            'site_name': self.site_name,
            'imported_by_user_id': self.imported_by_user_id,
            'system_recipe': False,   # hosted has shared library recipes; every Core recipe is the household's own
            # Default values for user-specific fields (will be overridden if user_prefs provided)
            'match_percentage': 0,
            'uses_expiring_items': False,
            'expiring_ingredient_count': 0,
            'available_ingredient_count': 0,
            'missing_ingredient_count': 0,
            'missing_ingredients': [],
            'expiring_ingredients': [],
            # Why it matched, per ingredient (the recipe page's have / use soon / buy rows)
            'ingredient_matches': [],
            'ignored_ingredient_count': 0,
            'weighted_available': 0,
            'weighted_total': 0,
            'notes': None,
            'favorite': False,
            'times_cooked': 0,
            'last_cooked': None,
        }

        # Override with user-specific preferences if provided
        if user_prefs:
            result['match_percentage'] = float(user_prefs.match_percentage) if user_prefs.match_percentage else 0
            result['uses_expiring_items'] = user_prefs.uses_expiring_items or False
            result['expiring_ingredient_count'] = user_prefs.expiring_ingredient_count or 0
            result['available_ingredient_count'] = user_prefs.available_ingredient_count or 0
            result['missing_ingredient_count'] = user_prefs.missing_ingredient_count or 0
            result['missing_ingredients'] = user_prefs.missing_ingredients or []
            result['expiring_ingredients'] = user_prefs.expiring_ingredients or []
            result['ingredient_matches'] = user_prefs.ingredient_matches or []
            result['ignored_ingredient_count'] = user_prefs.ignored_ingredient_count or 0
            result['weighted_available'] = float(user_prefs.weighted_available) if user_prefs.weighted_available else 0
            result['weighted_total'] = float(user_prefs.weighted_total) if user_prefs.weighted_total else 0
            result['notes'] = user_prefs.notes
            result['favorite'] = user_prefs.favorite or False
            result['times_cooked'] = user_prefs.times_cooked or 0
            result['last_cooked'] = user_prefs.last_cooked.isoformat() if user_prefs.last_cooked else None

        return result


class UserRecipePreference(Base):
    """User-specific preferences for shared recipes"""
    __tablename__ = "user_recipe_preferences"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    recipe_id = Column(String(36), ForeignKey("recipes.id", ondelete="CASCADE"), nullable=False)

    # User-specific preferences
    favorite = Column(Boolean, default=False)
    notes = Column(Text)
    times_cooked = Column(Integer, default=0)
    last_cooked = Column(DateTime)

    # Per-user match data (based on shared pantry, but stored per-user for flexibility)
    match_percentage = Column(DECIMAL(5, 2))
    uses_expiring_items = Column(Boolean, default=False)
    expiring_ingredient_count = Column(Integer, default=0)
    available_ingredient_count = Column(Integer, default=0)
    missing_ingredient_count = Column(Integer, default=0)
    missing_ingredients = Column(JSON)
    expiring_ingredients = Column(JSON)

    # Why a recipe matched: one entry per ingredient, and the weighted counts behind match_percentage (Task 8).
    ingredient_matches = Column(JSON)
    ignored_ingredient_count = Column(Integer, default=0)
    weighted_available = Column(DECIMAL(8, 3))
    weighted_total = Column(DECIMAL(8, 3))

    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationships
    user = relationship("User", back_populates="recipe_preferences")
    recipe = relationship("Recipe", back_populates="user_preferences")

    __table_args__ = (
        UniqueConstraint('user_id', 'recipe_id', name='uq_user_recipe_preference'),
        Index('idx_user_recipe_prefs_user', 'user_id'),
        Index('idx_user_recipe_prefs_recipe', 'recipe_id'),
        Index('idx_user_recipe_prefs_favorite', 'user_id', 'favorite'),
        Index('idx_user_recipe_prefs_match', 'user_id', 'match_percentage'),
    )


class NotificationPreferences(Base):
    """Per-user notification preferences stored in the database"""
    __tablename__ = "notification_preferences"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True, index=True)

    notify_expired = Column(Boolean, default=True, nullable=False)
    notify_tomorrow = Column(Boolean, default=True, nullable=False)
    notify_soon = Column(Boolean, default=True, nullable=False)
    notify_reminder = Column(Boolean, default=True, nullable=False)
    notification_time = Column(String(5), default='09:00', nullable=False)
    warning_threshold = Column(Integer, default=7, nullable=False)
    critical_threshold = Column(Integer, default=3, nullable=False)

    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)


class CategoryOverride(Base):
    """Per-user category overrides for barcodes and product names"""
    __tablename__ = "category_overrides"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    key = Column(String(500), nullable=False)  # "barcode:<value>" or "name:<lowercase-name>"
    category = Column(String(255), nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    __table_args__ = (
        UniqueConstraint('user_id', 'key', name='uq_user_category_override'),
        Index('idx_category_overrides_user', 'user_id'),
    )


class UserCookingPreferences(Base):
    """Per-person cooking preferences. The meal planner leaves out recipes with anyone's allergen and the asking
    person's own diet (services/restrictions.py)."""
    __tablename__ = "user_cooking_preferences"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True, index=True)
    dietary = Column(JSON, nullable=True)      # e.g. ["vegetarian", "gluten-free"]
    allergens = Column(JSON, nullable=True)    # e.g. ["nuts", "dairy"]
    cuisines = Column(JSON, nullable=True)
    skill_level = Column(String(20), nullable=True)
    max_cook_time = Column(Integer, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)


class HouseholdSettings(Base):
    """The household's own settings, one row (id 1). Hosted keeps these on its pantry row; Core has one household."""
    __tablename__ = "household_settings"

    id = Column(Integer, primary_key=True)
    meal_times = Column(JSON, nullable=True)   # slot -> "HH:MM"; empty means the defaults
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)


class MealPlanEntry(Base):
    """One planned meal: a recipe (or a free-text note) on a date, in a slot.

    Core is single-tenant (one household per install), so the plan belongs to the
    install and every signed-in user sees and edits the same calendar, exactly as
    with recipes.

    `plan_date` is a plain DATE with no time zone on purpose: "dinner on the 13th"
    means the 13th wherever the viewer is, and a timestamp here is how the UTC
    off-by-one date bug got in before.

    `title` is a snapshot, and recipe_id is SET NULL on recipe delete, so a past
    plan keeps its name instead of going blank.
    """
    __tablename__ = "meal_plan_entries"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    plan_date = Column(Date, nullable=False)
    slot = Column(String(20), nullable=False)  # 'breakfast'|'lunch'|'dinner'|'snack'
    recipe_id = Column(String(36), ForeignKey("recipes.id", ondelete="SET NULL"), nullable=True)
    title = Column(String(255), nullable=False)
    servings = Column(Integer, nullable=True)
    notes = Column(Text, nullable=True)
    source = Column(String(20), nullable=False, default="manual")  # 'manual' | 'suggested'
    created_by_user_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    cooked_at = Column(DateTime, nullable=True)
    # Planned leftovers point at the meal they come from (left off the shopping list: same food again).
    leftover_of = Column(String(36), nullable=True)
    # A short note on when to do something ("take the chicken out at 5") and a reminder time "HH:MM", which the
    # calendar download carries as an alarm. No push: Core sends nothing.
    cue = Column(String(160), nullable=True)
    remind_time = Column(String(5), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    __table_args__ = (
        Index('idx_meal_plan_date', 'plan_date'),
    )


class UserPasskey(Base):
    """A passkey a person added (catch-up Task 14). The public key only; deleted with the user (ON DELETE CASCADE)."""
    __tablename__ = "user_passkeys"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    credential_id = Column(String(1400), nullable=False, unique=True)
    public_key = Column(LargeBinary, nullable=False)
    sign_count = Column(BigInteger, nullable=False, default=0)
    user_handle = Column(String(100), nullable=False)
    name = Column(String(80), nullable=False, default="Passkey")
    transports = Column(String(200), nullable=True)
    backed_up = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    last_used_at = Column(DateTime, nullable=True)


class PasskeyChallenge(Base):
    """A passkey challenge: single use, two minutes. `user_id` only when adding a passkey."""
    __tablename__ = "passkey_challenges"

    id = Column(String(64), primary_key=True)
    challenge = Column(String(200), nullable=False)
    purpose = Column(String(10), nullable=False)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=True)
    expires_at = Column(DateTime, nullable=False, index=True)
