# Profile CSV Tools - DEPRECATED

**This documentation has been consolidated into [PROFILE_MANAGEMENT.md](PROFILE_MANAGEMENT.md)**

All profile CSV validation, sync, and reporting functionality is now provided by the unified `profile-tool.mjs`:

```bash
npm run profile:validate    # Validate files
npm run profile:sync        # Check consistency
npm run profile:fix         # Fix column ordering
npm run profile:report      # Generate report
```

See [PROFILE_MANAGEMENT.md](PROFILE_MANAGEMENT.md) for:
- Complete schema reference
- Tool usage and examples
- Best practices
- Validation rules and checklist
- Common errors and debugging

## Legacy Information

The original separate tools have been consolidated:
- `validate-profiles.mjs` → `profile-tool.mjs validate` command
- `sync-profiles.mjs` → `profile-tool.mjs sync|fix|report` commands

Same functionality, unified codebase, reduced file count and duplication.
