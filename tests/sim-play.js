(() => {
  const appRequire = window.require;
  const mock = { positions: {}, sequence: {}, hidden: false };
  Object.defineProperty(document, "hidden", { configurable: true, get: () => mock.hidden });
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => mock.hidden ? "hidden" : "visible" });
  window.mock = mock;
  window.require = (name) => {
    const module = appRequire(name);
    if (name !== "premierepro") return module;
    const original = module.Project.getActiveProject;
    module.Project.getActiveProject = async () => {
      const project = await original();
      if (!project) return null;
      const id = project.guid;
      project.getActiveSequence = async () => {
        if (mock.sequence[id] === null) return null;
        return {
          guid: mock.sequence[id] || id + "-seq",
          getPlayerPosition: async () => {
            const seconds = mock.positions[id] || 0;
            return { seconds, ticks: String(Math.round(seconds * 254016000000)) };
          }
        };
      };
      return project;
    };
    return module;
  };
})();
