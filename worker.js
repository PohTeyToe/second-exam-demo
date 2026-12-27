// Only JSON data crosses from the controls into Python.
async function start() {
  importScripts("runtime/pyodide.js");
  const python = await loadPyodide({indexURL:new URL("runtime/", self.location).href});
  const files = await Promise.all(["splits.py","hud/train.py","hud/taskset.py","hud/README.md","pool.diff"].map(async path => {
    const response = await fetch(path);
    if (!response.ok) throw Error(path);
    return response.text();
  }));
  python.runPython(files[0]);
  python.globals.get("install")(...files.slice(1));
  const calculate = python.globals.get("calculate");
  self.onmessage = ({data}) => {
    try {
      const result = JSON.parse(calculate(JSON.stringify(data.settings)));
      self.postMessage({id:data.id, result});
    } catch {
      self.postMessage({id:data.id, error:true});
    }
  };
  self.postMessage({ready:true});
}
start().catch(() => self.postMessage({failed:true}));
