# PRUVO Java Backend (Spring Boot 3 / Java 21)

Base Maven + Spring Boot project structure prepared for mapping to the existing PRUVO React/Vite frontend (`/api/*`).

## Included Modules & Dependencies
- **Spring Web**: REST controllers under `/api/*` matching PRUVO's existing frontend contract.
- **Spring Data JPA + Hibernate**: Base timestamped entity lifecycle (`BaseTimestampEntity`) and relational persistence layer.
- **MySQL, H2 & PostgreSQL**:
  - Default (`src/main/resources/application.properties`): MySQL 8+ (`pruvo_db`) configured via `DB_URL`, `DB_USERNAME`, and `DB_PASSWORD`, using `MySQLDialect` and `ddl-auto=update`.
  - `dev` profile (`-Dspring-boot.run.profiles=dev`): embedded H2 in PostgreSQL compatibility mode (`./data/pruvo-dev`), plus H2 Console at `/h2-console`.
  - `postgres` profile (`-Dspring-boot.run.profiles=postgres`): PostgreSQL configured via `DB_URL`, `DB_USERNAME`, and `DB_PASSWORD`.
- **Flyway**: Database schema migrations under `src/main/resources/db/migration` (enabled for `dev`, `test`, and `postgres` profiles); optional MySQL bootstrap DDL is available at `src/main/resources/db/mysql/pruvo_db_setup.sql`.
- **Spring Security + BCrypt**: CORS preconfigured for `http://localhost:3000` / `http://localhost:5173` with credentials (`Authorization`, `X-Requested-With`, and cookie headers) plus `BCryptPasswordEncoder(12)`.
- **OpenAPI / Swagger UI**: Available at `/swagger-ui.html`.
- **JUnit 5 & Mockito**: Test suite configured under `src/test/java` (`test` profile uses H2 + Flyway).

## Running Locally (Requires JDK 21, Maven 3.9+, and MySQL 8+)
```bash
cd backend
mvn test
export DB_URL="jdbc:mysql://localhost:3306/pruvo_db?createDatabaseIfNotExist=true&useSSL=false&allowPublicKeyRetrieval=true&serverTimezone=UTC"
export DB_USERNAME="root"
export DB_PASSWORD="your-mysql-password"
mvn spring-boot:run
```

To run with embedded H2 (no external DB needed):
```bash
mvn spring-boot:run -Dspring-boot.run.profiles=dev
```

To run with PostgreSQL:
```bash
export DB_URL="jdbc:postgresql://localhost:5432/pruvo"
export DB_USERNAME="pruvo"
export DB_PASSWORD="your-password"
mvn spring-boot:run -Dspring-boot.run.profiles=postgres
```
