import pytest

from app.core.config import Settings


@pytest.mark.parametrize("path, field", [
    ("products", "name"), ("products", "unit_price"), ("products", "is_active"),
    ("companies", "name"), ("companies", "discount_percent"),
    ("users", "full_name"), ("users", "password"),
])
def test_null_for_a_required_field_is_a_validation_error(client, auth, seed, path, field):
    target = {"products": seed["products"]["beans"], "companies": seed["companies"]["acme"],
              "users": seed["users"]["staff"]}[path]
    r = client.patch(f"/api/v1/{path}/{target.id}", json={field: None}, headers=auth["admin"])
    assert r.status_code == 422
    assert r.json()["error"]["details"][0]["field"] == field


def test_null_still_clears_optional_fields(client, auth, seed):
    cid = seed["companies"]["acme"].id
    client.patch(f"/api/v1/companies/{cid}", json={"credit_limit": "500"}, headers=auth["admin"])
    r = client.patch(f"/api/v1/companies/{cid}", json={"credit_limit": None}, headers=auth["admin"])
    assert r.status_code == 200 and r.json()["credit_limit"] is None


@pytest.mark.parametrize("secret", ["short", "dev-only-secret-change-me-dev-only-secret",
                                    "replace-with-a-long-random-string-please-now"])
def test_production_refuses_a_guessable_jwt_secret(secret):
    with pytest.raises(RuntimeError):
        Settings(environment="production", jwt_secret=secret).validate_for_production()


def test_production_accepts_a_random_secret():
    Settings(environment="production", jwt_secret="k" * 48).validate_for_production()
