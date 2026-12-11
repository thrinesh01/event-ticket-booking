import os
from app.db.session import SessionLocal
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models.user import User, UserRole


def create_admin(
    db: Session,
    name: str,
    email: str,
    password: str,
) -> User:
    normalized_email = email.strip().lower()

    existing_admin = db.scalar(
        select(User).where(User.email == normalized_email)
    )

    if existing_admin:
        raise ValueError("An account with this email already exists")

    admin = User(
        name=name.strip(),
        email=normalized_email,
        password_hash=hash_password(password),
        role=UserRole.ADMIN,
    )

    db.add(admin)

    try:
        db.commit()
        db.refresh(admin)
    except IntegrityError:
        db.rollback()
        raise ValueError(
            "An account with this email already exists"
        ) from None

    return admin

def main():
    name = os.getenv("ADMIN_NAME")
    email = os.getenv("ADMIN_EMAIL")
    password = os.getenv("ADMIN_PASSWORD")

    if not all([name, email, password]):
        raise SystemExit(
            "ADMIN_NAME, ADMIN_EMAIL and ADMIN_PASSWORD "
            "must be set in the environment."
        )

    with SessionLocal() as db:
        try:
            create_admin(
                db=db,
                name=name,
                email=email,
                password=password,
            )
            print("Admin account created successfully.")
        except ValueError as error:
            raise SystemExit(str(error)) from None


if __name__ == "__main__":
    main()