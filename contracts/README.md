# Contracts

The OpenAPI contract is available in Swagger UI at `http://localhost:8080/docs/`
when the local stand is running. The source is `openapi/v1.yaml`; the Protobuf
contracts are in `proto/`. The stand routes requests to the real services.

Contract tests run with `go test ./contracts/...`. Use `make generate` to update
the generated clients after changing a contract.
