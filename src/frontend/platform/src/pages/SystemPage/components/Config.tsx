// @ts-strict-ignore
import { Button, toast } from '@bisheng/ui';
import { useContext, useEffect, useRef, useState } from "react";
import AceEditor from "react-ace";
import { useTranslation } from "react-i18next";

import { getSysConfigApi, setSysConfigApi } from "../../../controllers/API/user";
import { showApiError } from "../../../controllers/request";
import { locationContext } from "@/contexts/locationContext";


export default function Config() {

    const { reloadConfig } = useContext(locationContext)

    const [config, setConfig] = useState('')
    const [loaded, setLoaded] = useState(false)
    /** YAML validation errors stay on the page so the admin can fix them, instead of a toast that disappears */
    const [yamlErrors, setYamlErrors] = useState<string[]>([])
    /** Whether a save was attempted: errors stay hidden until the admin saves, so the page does not greet them with a wall of failures */
    const [saveAttempted, setSaveAttempted] = useState(false)

    const { t } = useTranslation()

    useEffect(() => {
        getSysConfigApi().then(jsonstr => {
            setConfig(jsonstr)
            codeRef.current = jsonstr
            setLoaded(true)
        }).catch(showApiError)
    }, [])

    const handleSave = () => {
        if (!loaded) return
        setSaveAttempted(true)
        if (validataRef.current.length) {
            setYamlErrors(validataRef.current.map(el => el.text).filter(Boolean))
            return
        }
        setYamlErrors([])

        setSysConfigApi({ data: codeRef.current }).then(res => {
            setSaveAttempted(false)
            toast.show({ type: 'success', message: [String(t('prompt') ?? ''), String(t('saved') ?? '')].filter(Boolean).join('\n') })
            setConfig(codeRef.current)

            // 更新配置信息
            reloadConfig()
        }).catch(showApiError)
    }

    const codeRef = useRef('')
    const validataRef = useRef([])
    return <div className="flex h-full max-w-[80%] mx-auto flex-col pt-6 pb-4">
        <p className="font-bold mb-2 shrink-0">{t('system.parameterConfig')}</p>
        <AceEditor
            width="100%"
            value={config || ''}
            mode="yaml"
            theme={"twilight"}
            highlightActiveLine={true}
            showPrintMargin={false}
            fontSize={14}
            showGutter
            enableLiveAutocompletion
            name="CodeEditor"
            onChange={(value) => codeRef.current = value}
            onValidate={(e) => {
                validataRef.current = e
                // After a failed save the error list follows the editor live: fixing the YAML makes the entries disappear
                if (saveAttempted) setYamlErrors(e.map(el => el.text).filter(Boolean))
            }}
            className="min-h-0 w-full flex-1 rounded-lg border-[1px] border-border custom-scroll"
        />
        {saveAttempted && yamlErrors.length > 0 && (
            <div role="alert" className="mt-3 shrink-0 rounded-md border border-destructive bg-destructive/10 p-3 text-sm text-foreground">
                <p className="font-medium">{String(`yaml${t('formatError')}`)}</p>
                <ul className="mt-1 list-disc pl-5">
                    {yamlErrors.map((message, i) => <li key={i}>{message}</li>)}
                </ul>
            </div>
        )}
        <div className="flex justify-center mt-4 shrink-0">
            <Button disabled={!loaded} onClick={handleSave}>{t('save')}</Button>
        </div>
    </div>
};
