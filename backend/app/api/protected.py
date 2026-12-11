
from fastapi import APIRouter, Depends

from app.core.dependencies import get_current_user, require_admin
from app.models.user import User
from app.schemas.auth import UserResponse


router = APIRouter(tags=["Protected"])


@router.get(
    "/api/v1/auth/me",
    response_model=UserResponse,
)
def get_my_profile(
    current_user: User = Depends(get_current_user),
):
    return current_user


@router.get(
    "/api/v1/admin/me",
    response_model=UserResponse,
)
def get_admin_profile(
    current_user: User = Depends(require_admin),
):
    return current_user
