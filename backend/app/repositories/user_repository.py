from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.user import User


class UserRepository:
    def __init__(self, session: Session) -> None:
        self.session = session

    def get(self, uid: str) -> User | None:
        return self.session.get(User, uid)

    def get_by_email(self, email: str, *, for_update: bool = False) -> User | None:
        statement = select(User).where(User.email == email.lower().strip())
        if for_update:
            statement = statement.with_for_update()
        return self.session.scalar(statement)

    def get_by_google_subject(self, subject_hash: str) -> User | None:
        statement = select(User).where(User.google_subject_hash == subject_hash).with_for_update()
        return self.session.scalar(statement)

    def add(self, user: User) -> None:
        self.session.add(user)
