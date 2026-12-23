import { Button } from '@/components/ui/button'
export const A = ({ v, rest }: { v: 'outline' | 'ghost'; rest: object }) => <Button {...rest} variant={v} data-row="1">Save</Button>
