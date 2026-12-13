-- Hand-written rows for the upgrade tests (no real data). Two people whose email addresses do not clash by case,
-- so the case-insensitive email index can be made; items, a shopping list, a recipe with a person's preference, and
-- a meal plan entry.
SET search_path = public;

INSERT INTO users (id, username, password_hash, email, full_name, is_active, is_admin, is_demo, email_verified,
                   onboarding_done, timezone, created_at)
VALUES ('00000000-0000-0000-0000-00000000000a', 'admin', 'x', 'admin@example.com', 'Admin', true, true, false, true,
        true, 'America/New_York', '2026-11-01 10:00:00'),
       ('00000000-0000-0000-0000-00000000000b', 'sam', 'x', 'Sam@Example.com', 'Sam', true, false, false, true,
        false, NULL, '2026-11-02 10:00:00');

INSERT INTO items (id, name, brand, category, location, quantity, expiry_date, notes, manually_added,
                   qr_label_generated, added_date, updated_date)
VALUES (1, 'Milk', NULL, 'Dairy', 'Fridge', 2, '2026-12-20', NULL, true, false, '2026-12-01 09:00:00', '2026-12-01 09:00:00'),
       (2, 'Rice', 'Uncle', 'Pasta & Grains', 'Pantry', 1, NULL, 'big bag', false, true, '2026-12-02 09:00:00', '2026-12-02 09:00:00');
SELECT setval('items_id_seq', 2);

INSERT INTO shopping_list (id, name, category, quantity, checked, inventory_item_id, added_date, updated_date)
VALUES (1, 'Eggs', 'Dairy', 12, false, NULL, '2026-12-03 09:00:00', '2026-12-03 09:00:00'),
       (2, 'Milk', 'Dairy', 1, true, 1, '2026-12-03 09:05:00', '2026-12-03 09:05:00');
SELECT setval('shopping_list_id_seq', 2);

INSERT INTO recipes (id, imported_by_user_id, name, description, ingredients, instructions, servings, created_at,
                     updated_at)
VALUES ('00000000-0000-0000-0000-0000000000r1', '00000000-0000-0000-0000-00000000000a', 'Rice pudding', 'Slow and sweet',
        '[{"name": "rice", "quantity": "1 cup"}, {"name": "milk", "quantity": "4 cups"}]', '["Simmer.", "Stir."]', 4,
        '2026-12-04 09:00:00', '2026-12-04 09:00:00');

INSERT INTO user_recipe_preferences (id, user_id, recipe_id, favorite, notes, times_cooked, created_at, updated_at)
VALUES ('00000000-0000-0000-0000-0000000000p1', '00000000-0000-0000-0000-00000000000b',
        '00000000-0000-0000-0000-0000000000r1', true, 'less sugar', 3, '2026-12-04 09:00:00', '2026-12-04 09:00:00');

INSERT INTO meal_plan_entries (id, plan_date, slot, recipe_id, title, servings, source, created_by_user_id,
                               created_at, updated_at)
VALUES ('00000000-0000-0000-0000-0000000000m1', '2026-12-14', 'dinner', '00000000-0000-0000-0000-0000000000r1',
        'Rice pudding', 4, 'manual', '00000000-0000-0000-0000-00000000000a', '2026-12-05 09:00:00',
        '2026-12-05 09:00:00');
