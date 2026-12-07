# Third-party notices

## Source code reuse

No source code was copied from the reference repositories listed in spec §2 (fastapi/full-stack-fastapi-template, zhanymkanov/fastapi-best-practices, benavlabs/FastAPI-boilerplate, alan2207/bulletproof-react, mantle-bearer/fullstack-fastapi-template, lijianqiao/fastapi-admin-v4, copier-org/copier). They were used as design references only. If code is reused later, record here: source repository, pinned commit/tag, files, license, and keep the original attribution/NOTICE.

## Dependencies

Runtime and development dependencies are declared and locked in `backend/pyproject.toml` + `backend/uv.lock` and `frontend/package.json` + `frontend/pnpm-lock.yaml`. Their licenses must be reviewed before release (e.g. `uvx pip-licenses` in the backend environment and `pnpm licenses list` in `frontend/`); only licenses approved for commercial use may ship.
