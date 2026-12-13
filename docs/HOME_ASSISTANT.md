# Home Assistant

pantryPal exposes a REST API that Home Assistant can read and write with an API key.


## Quick Setup

Add this to your `configuration.yaml`:

```yaml
sensor:
  - platform: rest
    name: Pantry Expiring Items
    resource: http://YOUR_SERVER:8888/api/stats/expiring?days=7
    headers:
      X-API-Key: YOUR_API_KEY_HERE
    value_template: "{{ value_json.summary.total_expiring }}"
    json_attributes:
      - summary
      - items
    scan_interval: 3600
```

## Shopping list

Add to the shopping list from an automation or a voice assistant with `rest_command`:

```yaml
rest_command:
  pantry_add_to_shopping:
    url: http://YOUR_SERVER:8888/api/shopping-list
    method: POST
    headers:
      X-API-Key: YOUR_API_KEY_HERE
    content_type: "application/json"
    payload: '{"name": "{{ name }}", "quantity": {{ quantity | default(1) }}}'
```

Call it as `rest_command.pantry_add_to_shopping` with `name: Milk`. pantryPal picks an aisle for the item
automatically. (A name with a double quote in it would break this JSON payload.)

To choose the store or aisle yourself, add `store_id` and `aisle` to the payload:

- **`store_id`:** the `id` of one of your stores. `GET /api/shopping-stores` lists them.
- **`aisle`:** one of the keys in that same answer's `aisles` list: `produce`, `bakery`, `deli`, `meat`, `dairy`,
  `breakfast`, `pantry`, `baking`, `snacks`, `drinks`, `alcohol`, `household`, `personal`, `pet`, `frozen`, `other`.

An unknown aisle or store is refused with a 422 whose `code` is `unknown_aisle` or `unknown_store`. An aisle you choose
for an item name is remembered for next time.

**Other endpoints:**
- `GET /api/shopping-list` reads the list. Each item carries `store_id`, `aisle` and `checked`.
- `PUT /api/shopping-list/{id}` with `{"checked": true}` ticks an item.
- `POST /api/shopping-list/add-checked-to-inventory` moves checked items into the inventory. Send
  `{"location": "Fridge"}` to choose where; the default is Pantry.
- `POST /api/shopping-list` accepts a `client_id`. Sending the same `client_id` twice adds the item once, so a
  retried automation does not double it.

A read-only API key can read but not change the list.

## Generate API Key

1. Sign in to pantryPal web interface
2. Go to Settings
3. Scroll to "API Keys" section
4. Click "Generate New API Key"
5. Give it a name (e.g., "Home Assistant")
6. Copy the key and use it in your Home Assistant configuration

## Example Automation

```yaml
automation:
  - alias: "Morning Pantry Check"
    trigger:
      - platform: time
        at: "09:00:00"
    condition:
      - condition: numeric_state
        entity_id: sensor.pantry_expiring_items
        above: 0
    action:
      - service: notify.mobile_app
        data:
          title: "Pantry Alert"
          message: "{{ states('sensor.pantry_expiring_items') }} items expiring soon"
```

---
