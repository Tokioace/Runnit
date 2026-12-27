import { useEffect, useState } from 'react';
import '../../styles/iosBuildInfo.css';
import { readIosBuild, type IosBuild } from '../../lib/iosBuild';

export default function IosBuildInfo() {
  const [info, setInfo] = useState<IosBuild | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void readIosBuild(window.location.href, controller.signal).then(result => {
      if (result && !controller.signal.aborted) setInfo(result);
    });
    return () => controller.abort();
  }, []);
  if (!info) return null;
  return <details className="ios-build-info">
    <summary>RUNNIT iOS {info.version} · Build {info.build}</summary>
    <p>Code-Version für deinen Testbericht</p>
    <code dir="ltr">{info.commit}</code>
  </details>;
}
