from .common import *
import bcrypt
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.hazmat.primitives import serialization as s

Path("/keys/signing").mkdir(exist_ok=True)
Path("/keys/verification").mkdir(exist_ok=True)
key = Path("/keys/signing/private.pem")
if not key.exists():
    k = rsa.generate_private_key(65537, 2048)
    key.write_bytes(
        k.private_bytes(s.Encoding.PEM, s.PrivateFormat.PKCS8, s.NoEncryption())
    )
k = s.load_pem_private_key(key.read_bytes(), None)
Path("/keys/verification/public.pem").write_bytes(
    k.public_key().public_bytes(s.Encoding.PEM, s.PublicFormat.SubjectPublicKeyInfo)
)
with db() as c:
    for name in ["schema", "v8"]:
        c.execute(Path("db/" + name + ".sql").read_text())
    if not c.execute("SELECT 1 FROM migrations WHERE name='catalog'").fetchone():
        if not c.execute("select 1 from users").fetchone():
            password = secrets.token_urlsafe(24)
            Path("/keys/admin-password").write_text(password)
            c.execute(
                "INSERT INTO users(id,username,email,hash,role) VALUES(%s,'admin','admin@submittery.local',%s,'admin')",
                (uid(), bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()),
            )
            for i, p in enumerate(json.loads(Path("db/problems.json").read_text())):
                c.execute(
                    'INSERT INTO problems(id,title,slug,"order",description,difficulty,tags,starter_code,test_cases,time_limit,memory_limit,is_public) VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,true)',
                    (
                        uid(),
                        p["title"],
                        p["slug"],
                        i,
                        p["description"],
                        p["difficulty"],
                        p["tags"],
                        Jsonb({}),
                        Jsonb(p["test_cases"]),
                        p["time_limit"],
                        p["memory_limit"],
                    ),
                )
        c.execute(
            "UPDATE problems SET starter_code=%s",
            (
                Jsonb(
                    {
                        "python": "import sys\n\ndef solve():\n    data = sys.stdin.read().splitlines()\n    # Write your solution here\n    pass\n\nsolve()\n"
                    }
                ),
            ),
        )
        c.execute("INSERT INTO migrations VALUES ('catalog')")
    from .diagnostics import seed_patterns

    seed_patterns(c)
