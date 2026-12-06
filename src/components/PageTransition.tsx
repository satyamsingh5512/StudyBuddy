import { motion, AnimatePresence } from 'framer-motion';
import { useLocation } from '@/lib/router';
import { ReactNode } from 'react';

interface PageTransitionProps {
    children: ReactNode;
}

/**
 * Route change cross-fade, opacity only. The spring rise and scale that used
 * to run on every navigation was decoration in an app people move around all
 * day. With mode="wait" the old page fades out before the new one fades in.
 * Framer Motion ignores the global reduced-motion CSS rule; a 120ms opacity
 * fade with no movement is acceptable under reduced motion.
 */
const pageVariants = {
    initial: { opacity: 0 },
    enter: { opacity: 1, transition: { duration: 0.12, ease: 'easeOut' } },
    exit: { opacity: 0, transition: { duration: 0.08, ease: 'easeIn' } },
};

export default function PageTransition({ children }: PageTransitionProps) {
    const location = useLocation();

    return (
        <AnimatePresence mode="wait" initial={false}>
            <motion.div
                key={location.pathname}
                variants={pageVariants}
                initial="initial"
                animate="enter"
                exit="exit"
                className="w-full h-full"
            >
                {children}
            </motion.div>
        </AnimatePresence>
    );
}
