"""Every relative import in the gateway's route modules points at a module that exists.

Imports inside functions only run when a request reaches them, so a wrong one fails as a 500
in production while the rest of the suite stays green.
"""
import ast
import importlib.util
import pathlib

SERVICE = pathlib.Path(__file__).parent.parent
ROUTES = SERVICE / "app" / "routes"


def _exists(dotted):
    base = SERVICE.joinpath(*dotted.split("."))
    return base.with_suffix(".py").is_file() or (base / "__init__.py").is_file()


def test_every_relative_import_in_routes_resolves():
    missing = []
    for path in sorted(ROUTES.glob("*.py")):
        for node in ast.walk(ast.parse(path.read_text())):
            if not (isinstance(node, ast.ImportFrom) and node.level):
                continue
            name = "." * node.level + (node.module or "")
            target = importlib.util.resolve_name(name, "app.routes")
            if node.module is None:  # `from .. import x`: each x is a module in that package
                missing += [f"{path.name}:{node.lineno} {name} {a.name}" for a in node.names
                            if not _exists(f"{target}.{a.name}")]
            elif not _exists(target):
                missing.append(f"{path.name}:{node.lineno} {name}")
    assert not missing, missing
