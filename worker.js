// No user data enters the Python program text. Parameters cross as JSON.
async function start() {
  importScripts("runtime/pyodide.js");
  const python = await loadPyodide({indexURL:new URL("runtime/", self.location).href});
  const files = await Promise.all(["splits.py", "hud/train.py", "hud/taskset.py"].map(async path => {
    const response = await fetch(path);
    if (!response.ok) throw Error(path);
    return response.text();
  }));
  python.runPython(files[0]);
  python.globals.get("install")(files[1], files[2]);
  const calculate = python.globals.get("calculate");
  self.onmessage = ({data}) => {
    try {
      self.postMessage({id:data.id,result:JSON.parse(calculate(JSON.stringify(data.settings)))});
    } catch (err) {
      self.postMessage({id:data.id, error:true});
    }
  };
  self.postMessage({ready:true});
}
start().catch(() => self.postMessage({failed:true}));
