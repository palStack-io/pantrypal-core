import csv
import io

from sqlalchemy.orm import Session

from app.models import ItemDB

def escape_csv_field(value):
    if value is None:
        return ''
    value_str = str(value)
    if ',' in value_str or '"' in value_str or '\n' in value_str:
        value_str = value_str.replace('"', '""')
        return f'"{value_str}"'
    return value_str

def generate_csv_content(db: Session):
    items = db.query(ItemDB).order_by(ItemDB.updated_date.desc()).all()

    output = io.StringIO()
    writer = csv.writer(output)

    headers = ['Name', 'Barcode', 'Quantity', 'Location', 'Category', 'Expiry Date', 'Added Date', 'Notes']
    writer.writerow(headers)

    for item in items:
        row = [
            item.name or '',
            item.barcode or '',
            item.quantity or 1,
            item.location or '',
            item.category or '',
            item.expiry_date.isoformat() if item.expiry_date else '',
            item.added_date.isoformat() if item.added_date else '',
            item.notes or '',
        ]
        writer.writerow(row)

    return output.getvalue()
