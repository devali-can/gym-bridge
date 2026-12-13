# GymBridge agent rules
Project: multi-tenant gym web app. Source of truth: docs/CONTRACT.md. Read only the sections your task names.

## Hard rules
1. Never invent table, column, endpoint, enum, type or error-code names. Use exactly the ones in docs/CONTRACT.md. If something needed is missing or conflicts, STOP and report it. CONTRACT wins over the task text.
2. Never guess a library API. If unsure, read the package type definitions or README inside node_modules. Do not add libraries that are not listed in CONTRACT section 1.
3. Work only on the module in the task. Edit only the paths the task lists. Do not refactor finished modules.
4. SQL lives only in repository files (server/src/modules/*/repository.ts), server/src/db/ and test files. One exception: server/src/config/db.ts may contain the statements BEGIN, COMMIT and ROLLBACK inside withTransaction, and nothing else. Routes are thin, services hold rules, no HTTP objects inside services.
5. gymId comes only from req.auth (the verified JWT). Never from body, query or params. Every repository function on tenant data takes gymId as a required argument and filters by it.
6. Record of another gym, or a member not assigned to the trainer -> 404 NOT_FOUND. Wrong role -> 403 FORBIDDEN.
7. TypeScript strict. No any. Validate every request body, query and params with zod.
8. Parameterized SQL only ($1, $2). Never concatenate values into SQL.
9. Do not create README or extra docs unless the task asks.
10. password_hash never appears in any API response, log or object a repository returns to a route. Never commit .env or put secrets in code.

## Workflow per task
- Read AGENTS.md, then only the CONTRACT sections the task names, then docs/PROGRESS.md.
- Implement, run the Verify commands, fix until they pass.
- Append 3 to 6 lines to docs/PROGRESS.md: module id, files created, passing commands, anything deferred.
- Final answer: files changed plus a short Verify summary. No long explanations.