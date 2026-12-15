FROM node:22-bookworm-slim
RUN npm install --global @anthropic-ai/claude-code && claude --version
USER node
WORKDIR /tmp
CMD ["sleep", "infinity"]
