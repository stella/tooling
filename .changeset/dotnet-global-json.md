---
"@stll/oxlint-config": patch
---

`stll-toolchain-changed` reads the .NET SDK version from the file that `setup-dotnet` names in `global-json-file`. The file must pin an exact `sdk.version`; a `latest*` `rollForward` policy selects a floating release and stays unreadable.
