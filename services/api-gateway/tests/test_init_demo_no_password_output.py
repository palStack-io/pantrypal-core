"""The start-up script says where demo and admin passwords live; it never prints them."""
import ast
import pathlib

ROOT = pathlib.Path(__file__).parent.parent


def test_no_print_call_mentions_a_password_value():
    tree = ast.parse((ROOT / "init_demo_data.py").read_text())
    leaks = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Call) and getattr(node.func, "id", None) == "print":
            for sub in ast.walk(node):
                if isinstance(sub, ast.Name) and "password" in sub.id.lower():
                    leaks.append((node.lineno, sub.id))
                if isinstance(sub, ast.Subscript) and isinstance(sub.slice, ast.Constant) \
                        and "password" in str(sub.slice.value).lower():
                    leaks.append((node.lineno, sub.slice.value))
    assert leaks == []
