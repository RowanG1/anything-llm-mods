# AnythingLLM Overview and How It Works

## Introduction
AnythingLLM is an open-source, full-stack application that allows users to chat with their documents using AI. It supports multiple LLM providers, vector databases, and embedding models. The system is designed for self-hosting or cloud deployment, with features like multi-user support, workspace isolation, and customizable chat modes.

## User Management
- **Admin Account**: The first user created is automatically an admin. A strong password is recommended (e.g., "AdminP@ssw0rd2024!" with uppercase, lowercase, numbers, and symbols).
- **Adding Users**: Admins can add users via the admin panel. No automatic email invites are sent; users must be informed manually of their credentials.
- **Roles and Permissions**: 
  - Admins have full access, including system settings and all workspaces.
  - Regular users have access to assigned workspaces only.
  - Permissions are role-based, with admins controlling user access.

## Workspaces and Chats
- **Workspaces**: Isolated environments for documents, chats, and settings. Users can have multiple workspaces, but chats are confined to one workspace.
- **Chat Visibility**: 
  - Chats are visible to the user who created them and to admins.
  - Other users in the same workspace cannot see each other's chats (unless they are admins).
- **Why Workspace Isolation?**: Ensures data security, relevance, and performance. Cross-workspace queries could expose sensitive data or overload resources.

## Chat Modes
- **Chat Mode**: Uses both uploaded documents and the AI's general knowledge. Conversational and flexible, good for brainstorming.
- **Query Mode**: Uses only document information. If no relevant info is found, it responds accordingly. Best for factual, document-based answers.
- **Visual Indication**: No explicit visual indicator in the chat UI for Query mode. Users must check workspace settings to confirm the mode.

## Product Positioning
- **All-in-one RAG and agent system**: AnythingLLM combines chat UI, document ingestion, retrieval, model/provider configuration, workspace management, and agent features into one application rather than requiring a separate custom stack for each concern.
- **Built for more than demos**: It is designed to support practical workloads where teams need control over models, embeddings, vector stores, workspaces, permissions, and deployment approach.
- **Local-first, but not local-only**: It can be run locally or in Docker, and it can use either local/self-hosted model providers or hosted APIs.

## Workspace Settings
- **Access Control**: Only admins and workspace managers can modify workspace settings (e.g., chat modes, prompts, vector database configs).
- **Regular Users**: Cannot change workspace settings; they can only chat within assigned workspaces.

## Architecture and Key Components
- **Frontend**: React-based UI for chatting, managing workspaces, and admin functions.
- **Server**: Node.js backend handling API endpoints, auth/session validation, workspace access control, chat orchestration, and provider integrations.
- **Collector**: A separate Node.js service that parses uploaded documents, links, images-with-text, and other supported inputs into extracted text/documents ready for chunking and embedding.
- **Database**: Prisma with SQLite by default, with PostgreSQL as an alternative, for storing users, chats, workspaces, invites, settings, and other app state.
- **Document Storage**: The app stores source and parsed document artifacts on disk so they can be reviewed, reattached to workspaces, or re-indexed later.
- **Vector Database**: Stores retrieval-ready chunk embeddings plus chunk text/metadata for retrieval-augmented generation (RAG). The default is LanceDB, but external providers such as Pinecone, Qdrant, PGVector, and others are supported.
- **Vector Cache**: A local cache of already embedded document chunks. This is mainly used to avoid recomputing embeddings during re-indexing, recovery, vector DB migration, or when the same document is attached to another workspace. It is not the normal query-time retrieval path.
- **LLM Integration**: Supports hosted providers such as OpenAI and Anthropic, plus local/self-hosted providers such as Ollama and LM Studio.
- **Embeddings**: Converts chunked document text into vectors for semantic search. Retrieval is primarily text-based, even when the source file was a scanned PDF or image that required OCR.
- **Security**: Multi-user mode with JWT auth, role-based access, and workspace-scoped isolation within a shared application instance.

## Notable Capabilities
- **No-code agent builder**: Includes built-in agent and flow features so users can define more advanced workflows without writing orchestration code from scratch.
- **Multi-model support**: Works with both commercial and open-source/self-hosted providers, including OpenAI, Anthropic, Gemini, Ollama, LM Studio, and others.
- **Multiple vector DB and embedding backends**: Supports swapping vector stores and embedding providers rather than forcing one hosted stack.
- **Multi-workspace and multi-user setup**: A single deployment can serve multiple users and multiple isolated workspaces.
- **Embeddable chat and API support**: Includes API endpoints and embed/chat widget capabilities for integrating the system into other products.
- **Multimodal support with caveats**: The app supports multimodal-capable providers and can ingest images/audio sources, but retrieval is still primarily text-centric after OCR/transcription or other extraction.

## Local vs Hosted Models
- **AnythingLLM itself can run locally or in Docker**, but the model provider can still be either local or remote.
- **Hosted model pattern**: The app runs on your machine or server, but sends prompts/context to a provider like OpenAI.
- **Local model pattern**: The app runs on your machine or server and talks to a local model server such as Ollama over HTTP.
- **Docker + Ollama**: The AnythingLLM container does not usually contain Ollama. Instead, the container talks to Ollama running on the host machine or another reachable machine, commonly via `host.docker.internal` on Docker Desktop.

## Document and Query Flow
1. A user uploads a document or adds a link in the UI.
2. The main server sends the file/link to the collector service for parsing, OCR, scraping, or normalization.
3. The extracted text is chunked and embedded by the main server.
4. Embeddings are stored in the selected vector DB, and cached locally for reuse.
5. When a user asks a question, the server embeds the query, searches the vector DB for the most relevant chunks, assembles prompt + retrieved context + chat history, and sends that to the configured LLM provider.
6. The resulting answer is returned to the UI and the chat is stored in the app database.

## Vector DB Mental Model
- **Core hierarchy**: In Pinecone-style terms, think of the storage model as `Index -> Namespace -> Vectors with metadata`.
- **Index**: The physical vector database or collection definition. A new index is usually needed when the vector math changes, such as:
  - different embedding dimensions
  - different similarity metrics
  - fundamentally different retrieval use cases
  - stricter isolation or scaling requirements
- **Rule of thumb**: One index should correspond to one vector space.
- **Namespace**: A logical partition inside an index. Namespaces are the main isolation boundary for retrieval. In an app like AnythingLLM, a workspace is a natural conceptual match for a namespace.
- **Important limitation**: A single query usually searches only one namespace at a time.
- **Metadata**: Flexible labels attached to each vector, such as document name, page number, source, or other chunk attributes. Metadata is used for filtering within a namespace.
- **Golden design rule**:
  - If data might be queried together, keep it in the same namespace and use metadata to filter.
  - If data must never mix, separate it into different namespaces.
- **Common anti-pattern**: Splitting every document into its own namespace. In practice, it is usually better to keep a user/workspace collection together and use metadata like document name or file path to filter.
- **Query behavior**: A typical retrieval query consists of:
  - query vector
  - target namespace
  - optional metadata filter
- **Query results**: Retrieval returns the closest full stored vectors, typically corresponding to chunk-level records. In practice, the system retrieves relevant chunks, not partial slices of vectors and not whole source documents.
- **Text storage strategy**: A vector DB like Pinecone does not force one storage pattern for chunk text. Two common approaches are:
  - store chunk text directly in vector metadata for simplicity
  - store only a reference/ID in metadata and keep the actual chunk text in another database or object store for better scalability
- **Scalable retrieval pattern**: In larger systems, the vector DB often returns IDs or references for the most relevant chunks, and a separate content store provides the actual text that is sent to the LLM.
- **What the vector DB actually does**: It performs similarity search over high-dimensional vectors rather than exact lookups like a traditional relational index.
- **ANN search**: Modern vector DBs use Approximate Nearest Neighbor search for speed. Common algorithm families include HNSW, IVF, and PQ.
- **Why approximate search matters**: Exact nearest-neighbor search compares against every vector, which becomes too expensive at scale. ANN trades a very small amount of accuracy for large speed gains.
- **Mental model**:
  - Index = universe
  - Namespace = room
  - Metadata = labels on items in the room
- **Concurrency note**: Ingestion and embedding work is usually processed in batches/worker waves rather than infinitely in parallel, so large document sets may be embedded in several rounds rather than all at once.

## Embeddings Mental Model
- **What embeddings are**: Embeddings convert text into numeric vectors. The output is not a keyword list, but a semantic representation of the meaning of the text.
- **Core idea**: Texts with similar meaning tend to produce vectors that are close together in vector space, while unrelated texts tend to be farther apart.
- **How they are used**:
  - semantic search
  - clustering/grouping similar content
  - recommendations and nearest-neighbor matching
- **Typical retrieval workflow**:
  - text chunk -> embedding -> store
  - user query -> embedding -> compare against stored embeddings -> retrieve nearest matches
- **Similarity math**: Systems often compare vectors using cosine similarity or a related distance/score measure.
- **Why they matter in RAG**: Embeddings are the foundation layer that makes vector search possible. The vector DB then acts as the search layer on top of those embeddings.
- **Practical intuition**: Embeddings let the system match by meaning rather than exact wording, so two phrases with similar intent can still be retrieved as related even if they do not share many keywords.

## Getting Started
1. **Install via Docker**: Use the pre-built image for the quickest production-style setup. In the standard Dockerized deployment, the built frontend and the backend are served together by the main app on port `3001`, while persistent storage is mounted from the host.
   - **Deployment to AWS**: A practical pattern is Route 53 -> CloudFront -> ALB -> ECS task/container. End users typically access a single public domain, with the frontend served at `/` and API routes served at `/api` by the same application container.
2. **Install from source**: Clone the repo, use the repo's Yarn setup scripts, and run services manually in development. In local dev, the frontend, server, and collector run as separate processes.
3. Set up LLM and embedding providers.
4. Create admin account.
5. Add users and workspaces.
6. Upload documents and start chatting.

## Critical API Call Examples
- **Login / session token**
  - Typical frontend pattern: send credentials, receive a JWT-like session token and filtered user object.
```json
POST /api/request-token
{
  "username": "alice",
  "password": "example-password"
}
```
```json
{
  "valid": true,
  "user": {
    "id": 1,
    "username": "alice",
    "role": "admin"
  },
  "token": "eyJhbGciOi..."
}
```
- **Create workspace via API**
  - API integrations typically use a bearer-style API key rather than browser session auth.
```json
POST /api/v1/workspace/new
Authorization: Bearer <api-key>

{
  "name": "Engineering Docs",
  "chatMode": "query",
  "topN": 4,
  "similarityThreshold": 0.25
}
```
```json
{
  "workspace": {
    "id": 79,
    "name": "Engineering Docs",
    "slug": "engineering-docs"
  },
  "message": "Workspace created"
}
```
- **Embedded/public chat**
  - The embed flow uses an embed ID and session ID and supports streaming chat responses.
```json
POST /api/embed/:embedId/stream-chat
{
  "sessionId": "session-123",
  "message": "Summarize the onboarding policy"
}
```
- **General request shape**
  - Browser UI calls the app's `/api/...` routes using the auth token stored in local storage.
  - External/system integrations can use `/api/v1/...` endpoints with an API key.
  - Chat requests are ultimately resolved by: auth -> workspace lookup -> vector retrieval -> LLM call -> response persistence.

For detailed docs, visit [AnythingLLM Documentation](https://docs.anythingllm.com).
